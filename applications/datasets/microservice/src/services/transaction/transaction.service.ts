import { createReadStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import { BadRequestException, Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Catalog, Dataset, Foundations, Storage } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { literal } from '@quarry/integrations/core/duckdb';
import { DuckDb } from '../../storage/duckdb';
import { type IncomingFile, requireFormat } from '../../storage/files';
import { CatalogService } from '@quarry/platform-kernel/services/Catalog/catalog.service';
import { TransactionRepository } from './transaction.repository';
import { Write } from './write.decorator';

import Transaction = Catalog.Transaction;

// Datasets have no other branches yet.
const BRANCH = Foundations.MAIN_BRANCH;

const CONTENT_TYPES: Record<Storage.File.Format, string> = {
    parquet: 'application/vnd.apache.parquet',
    csv:     'text/csv',
    json:    'application/json',
};


export interface CommittingTransaction {
    readonly transaction: Dataset.Transaction;
    readonly files:       Storage.File[];
}



@Injectable()
export class TransactionService {

    public constructor(
        private readonly gatekeeper: GatekeeperService, // @SecurityGate's
        private readonly catalog:    CatalogService,
        private readonly repository: TransactionRepository,
        private readonly lake:       Lake,
        private readonly duckdb:     DuckDb,
    ) {}



    @Transactional()
    public async open(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        type:       Transaction.Type,
        provenance: Transaction.Provenance,
        branch = Foundations.MAIN_BRANCH,
    ): Promise<Dataset.Transaction> {

        const opened = await this.catalog.transactions.open(principal, datasetRid, type, provenance, branch);

        return Dataset.Transaction.fromCatalog(opened);
    }



    @Transactional()
    public async openMany(
        principal: Principal.User,
        openings:  Dataset.Transaction.Opening[],
        branch = Foundations.MAIN_BRANCH,
    ): Promise<Dataset.Transaction[]> {

        const targets = openings.map(Dataset.Transaction.Opening.toCatalog);
        const opened  = await this.catalog.transactions.openMany(principal, targets, branch);

        return opened.map(Dataset.Transaction.fromCatalog);
    }



    @Transactional()
    public async heartbeatMany(
        principal:    Principal,
        transactions: Record<Dataset.Rid, Transaction.Rid>,
    ): Promise<void> {
        await this.catalog.transactions.heartbeatMany(principal, transactions);
    }



    // Writes these values into an open transaction as one JSON Lines file (`filename`, a .jsonl name), one value per
    // line: a raw file with no schema, which a transform reads with files().
    @Write()
    public async writeFromJson(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
        filename:       string,
        values:         unknown[],
    ): Promise<void> {

        const key   = Catalog.getStorageKey(datasetRid, transactionRid, filename);
        const lines = values.map(value => JSON.stringify(value)).join('\n');

        const stored = await this.lake.upload(key, Readable.from([lines]), CONTENT_TYPES.json);

        await this.addFile(principal, datasetRid, transactionRid, filename, {
            format:   'json',
            key,
            bytes:    stored.bytes,
        });
    }



    // Writes these values into an open transaction as one Parquet file (`filename`, a .parquet name), its columns
    // inferred from the values by DuckDB. An object inside a value becomes a struct with every key any value has, so
    // a missing key reads as null: pass one whose missing keys matter (an edit's properties) as a JSON string.
    @Write()
    public async writeFromJsonToParquet(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
        filename:       string,
        values:         unknown[],
    ): Promise<void> {

        const key  = Catalog.getStorageKey(datasetRid, transactionRid, filename);
        const json = path.join(os.tmpdir(), `${transactionRid}-${filename}.jsonl`);
        const file = path.join(os.tmpdir(), `${transactionRid}-${filename}`);

        try {
            const lines = values.map(value => JSON.stringify(value)).join('\n');
            const query = `COPY (SELECT * FROM read_json(${literal(json)}, format = 'newline_delimited')) `
                        + `TO ${literal(file)} (FORMAT parquet)`;

            await fs.writeFile(json, lines);
            await this.duckdb.with(connection => connection.run(query));

            const stored = await this.lake.upload(key, createReadStream(file), CONTENT_TYPES.parquet);

            await this.registerFile(principal, datasetRid, transactionRid, filename, stored.bytes);
        }
        finally {
            await fs.rm(json, { force: true });
            await fs.rm(file, { force: true });
        }
    }



    // Authorize before storing bytes and drain a refused upload so the HTTP request can finish.
    public async openUpload(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        mode:       'snapshot' | 'append',
        file:       IncomingFile,
    ): Promise<Dataset.Transaction> {

        const filename = requireFormat(file);

        let transaction: Dataset.Transaction;

        try {
            transaction = await this.open(principal, datasetRid, mode, { type: 'user-upload', filename });
        }
        catch (error) {
            file.stream.resume();       // drain the upload, or the request never ends
            throw error;
        }

        try {
            const stored    = await this.storeUpload(datasetRid, transaction.rid, filename, file.stream);
            const { files } = await this.getVersionFiles(principal, datasetRid, BRANCH);

            if (mode === 'append' && files.some((existing) => existing.format !== stored.format)) {
                const message = `${filename} is ${stored.format}, the dataset's files are ${files[0]!.format} — `
                              + 'upload it as a snapshot to replace them';

                throw new BadRequestException(message);
            }

            await this.addFile(principal, datasetRid, transaction.rid, filename, stored);

            return transaction;
        }
        catch (error) {
            file.stream.resume();       // drain what's left, or the request never ends

            await this.abandon('catalog.transaction.upload', datasetRid, transaction.rid);

            throw error;
        }
    }



    // A URL that PUTs one file of a job's output into its open transaction, and only an open one.
    @SecurityGate('write')
    @Write()
    public async getSignedWriteUrl(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
        filename:       string,
    ): Promise<string> {

        const key = Catalog.getStorageKey(datasetRid, transactionRid, filename);

        return this.lake.presignPut(key);
    }



    public async registerFile(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
        filename:       string,
        bytes:          number,
    ): Promise<void> {

        const key    = Catalog.getStorageKey(datasetRid, transactionRid, filename);
        const format = Storage.File.formatOf(filename)!;

        if (format === 'parquet')
            await this.duckdb.describeParquet(this.lake.url(key));

        await this.addFile(principal, datasetRid, transactionRid, filename, {
            format,
            key,
            bytes,
        });
    }



    // The transaction's row lock keeps the format comparison and registration together.
    @Transactional()
    private async addFile(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
        logicalPath:    string,
        file:           Storage.File,
    ): Promise<void> {

        await this.catalog.transactions.registerFile(principal, datasetRid, transactionRid, logicalPath, file);

        const existing = await this.repository.getOtherFormat(principal, transactionRid, file.format);

        if (existing)
            throw new BadRequestException(`${logicalPath} is ${file.format}; the output's other files are ${existing}`);
    }



    @Transactional()
    public async assertOpen(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
    ): Promise<void> {
        await this.catalog.transactions.assertOpen(principal, datasetRid, transactionRid);
    }



    // These open transactions, each with the files it adds: what the new views they bring come from.
    @Transactional()
    public async getCommittingMany(
        principal:    Principal,
        transactions: Record<Dataset.Rid, Transaction.Rid>,
    ): Promise<CommittingTransaction[]> {
        const pending = await this.catalog.transactions.getCommittingMany(principal, transactions);

        return pending.map(({ transaction, files }) => ({
            transaction: Dataset.Transaction.fromCatalog(transaction),
            files,
        }));
    }



    @Transactional()
    public async getIncrementalCursor(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        column:     string,
        branch = Foundations.MAIN_BRANCH,
    ): Promise<string | null> {
        const cursors = await this.getIncrementalCursors(principal, { [datasetRid]: column }, branch);

        return cursors[datasetRid];
    }



    @Transactional()
    public async getIncrementalCursors(
        principal: Principal,
        columns:   Record<Dataset.Rid, string>,
        branch = Foundations.MAIN_BRANCH,
    ): Promise<Record<Dataset.Rid, string | null>> {

        return this.repository.getIncrementalCursors(principal, columns, branch);
    }



    @Transactional()
    public async getLatestMany(
        principal:   Principal,
        datasetRids: Dataset.Rid[],
        branch = Foundations.MAIN_BRANCH,
    ): Promise<Record<Dataset.Rid, Dataset.Transaction | null>> {

        const latest = await this.catalog.transactions.getLatestMany(principal, datasetRids, branch);
        const result: Record<Dataset.Rid, Dataset.Transaction | null> = {};

        for (const rid of datasetRids) {
            const transaction = latest[rid];

            result[rid] = transaction ? Dataset.Transaction.fromCatalog(transaction) : null;
        }

        return result;
    }



    @Transactional()
    public async getHistory(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        branch:     Foundations.Branch,
        offset:     number,
        limit:      number,
    ): Promise<Dataset.API.GetHistory.Entry[]> {

        const entries = await this.catalog.transactions.getHistory(principal, datasetRid, branch, offset, limit);

        return entries.map(entry => ({
            ...entry,
            transaction: Dataset.Transaction.fromCatalog(entry.transaction),
        }));
    }



    @Transactional()
    public async abortMany(principal: Principal, transactions: Record<Dataset.Rid, Transaction.Rid>): Promise<void> {
        await this.catalog.transactions.abortMany(principal, transactions);
    }



    @Transactional()
    public async abort(principal: Principal, datasetRid: Dataset.Rid, transactionRid: Transaction.Rid): Promise<void> {
        await this.catalog.transactions.abort(principal, datasetRid, transactionRid);
    }



    @Transactional()
    public async getVersionFiles(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        branch:     Foundations.Branch,
        sequence?:  Dataset.Sequence,
    ): Promise<Catalog.Version> {
        return this.catalog.transactions.getVersionFiles(principal, datasetRid, branch, sequence);
    }



    private async storeUpload(
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
        filename:       string,
        stream:         Readable,
    ): Promise<Storage.File> {

        const format = Storage.File.formatOf(filename)!;
        const key    = Catalog.getStorageKey(datasetRid, transactionRid, filename);

        const stored = await this.lake.upload(key, stream, CONTENT_TYPES[format]);

        if (stored.bytes === 0)
            throw new BadRequestException(`${filename} is empty`);

        return {
            key,
            format,
            bytes: stored.bytes,
        };
    }



    // A failed abort is left to the stale-transaction sweep: the caller's own error is the one to report.
    private async abandon(caller: string, datasetRid: Dataset.Rid, transactionRid: Transaction.Rid): Promise<void> {

        const self = Principal.SELF(caller);

        try {
            await this.abort(self, datasetRid, transactionRid);
        }
        catch {}
    }
}
