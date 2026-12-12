import { createReadStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import { BadRequestException, Injectable } from '@nestjs/common';
import { Catalog, Dataset, Foundations, Storage } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { literal } from '@quarry/integrations/core/duckdb';
import { DuckDb } from '../../storage/duckdb';
import { type IncomingFile, requireFormat } from '../../storage/files';
import { CatalogDB } from '../../catalog.db';
import { type CommittingTransaction, TransactionRepository } from './transaction.repository';
import { Write } from './write.decorator';

import Transaction = Catalog.Transaction;

// Datasets have no other branches yet.
const BRANCH = Foundations.MAIN_BRANCH;

const CONTENT_TYPES: Record<Storage.File.Format, string> = {
    parquet: 'application/vnd.apache.parquet',
    csv:     'text/csv',
    json:    'application/json',
};


// The dataset write protocol: open → upload under `Dataset.getStoragePrefix` → registerFile → commit, or abort.
// Files only: how they read is the dataset's views' (ViewService), and CatalogService commits a transaction with the
// view it brings. Reached as CatalogService's `transactions`. Every write to the lake is here: a person's upload, a
// job's files, another application's `writeFrom…`. Reading files is DatasetService's.
//
// Writers only ever add files. Nothing here deletes bytes: a `remove` only
// drops a logical path from the version, and the transaction sweep alone deletes objects.
//
// A transaction is always addressed through its dataset (datasetRid, then
// transactionRid): RLS needs write on that dataset for every step, and
// @Repository.Operation checks it's live; the repository 404s if the transaction isn't
// that dataset's.
@Injectable()
export class TransactionService {

    constructor(
        private readonly gatekeeper: GatekeeperService,
        private readonly repository: TransactionRepository,
        private readonly lake:       Lake,
        private readonly duckdb:     DuckDb,
    ) {}

    public async open(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        type:       Transaction.Type,
        provenance: Transaction.Provenance,
        branch = Foundations.MAIN_BRANCH,
    ): Promise<Transaction> {
        const row = await this.repository.open(principal, datasetRid, {
            rid:        Transaction.createRid(),
            branch,
            type,
            provenance,
        });

        return CatalogDB.Transaction.toDomain(row);
    }



    // One leased transaction on each dataset, in one database transaction: all open, or none (a dataset already
    // being written is a 409). Its writer renews them (`heartbeatMany`) until it commits or aborts them. Their
    // provenance is the opener's token's — a Forge job's — or else a person's, through this API.
    public async openMany(
        principal: Principal.User,
        openings:  Record<Dataset.Rid, Transaction.Opening>,
        branch = Foundations.MAIN_BRANCH,
    ): Promise<Transaction[]> {

        const provenance = principal.provenance ?? { type: 'user-api' };

        const values = Object.entries(openings).map(([datasetRid, opening]) => ({
            rid:               Transaction.createRid(),
            datasetRid:        datasetRid as Dataset.Rid,
            type:              opening.type,
            provenance,
            incrementalColumn: opening.type === 'snapshot'
                ? opening.incrementalColumn ?? null
                : null,
        }));

        const rows = await this.repository.openMany(principal, branch, values);

        return rows.map(CatalogDB.Transaction.toDomain);
    }



    public async heartbeatMany(
        principal:    Principal,
        transactions: Record<Dataset.Rid, Transaction.Rid>,
    ): Promise<void> {
        await this.repository.heartbeatMany(principal, this.getAddresses(transactions));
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

        const key   = Dataset.getStorageKey(datasetRid, transactionRid, filename);
        const lines = values.map(value => JSON.stringify(value)).join('\n');

        const stored = await this.lake.upload(key, Readable.from([lines]), CONTENT_TYPES.json);

        await this.repository.registerFile(principal, datasetRid, transactionRid, filename, {
            format:   'json',
            key,
            bytes:    stored.bytes,
            rowCount: null,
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

        const key  = Dataset.getStorageKey(datasetRid, transactionRid, filename);
        const json = path.join(os.tmpdir(), `${transactionRid}-${filename}.jsonl`);
        const file = path.join(os.tmpdir(), `${transactionRid}-${filename}`);

        try {
            // JSON Lines on disk, converted to Parquet beside it, then stored and described.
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



    // Files in, rows out (Foundry's model): a person's file, stored exactly as it came in one open transaction, which
    // CatalogService.upload commits with the view it brings. In order:
    //
    //   1. Open the transaction (snapshot or append): RLS answers whether the principal may write here at all,
    //      before anything about the file is.
    //   2. Store the file.
    //   3. Register it. An append joins the dataset's files: in their format, and not under a name they have
    //      (TransactionRepository.registerFile).
    //   4. On any failure, drain the request and abort the transaction.
    public async openUpload(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        mode:       'snapshot' | 'append',
        file:       IncomingFile,
    ): Promise<Transaction> {

        const filename = requireFormat(file);

        let transaction: Transaction;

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

            await this.repository.registerFile(principal, datasetRid, transaction.rid, filename, stored);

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

        const key = Dataset.getStorageKey(datasetRid, transactionRid, filename);

        return this.lake.presignPut(key);
    }



    // A file a job uploaded. Parquet: its footer gives its rows, and proves it's Parquet. How it reads is the view its
    // commit brings.
    public async registerFile(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
        filename:       string,
        bytes:          number,
    ): Promise<void> {

        const key    = Dataset.getStorageKey(datasetRid, transactionRid, filename);
        const format = Storage.File.formatOf(filename)!;

        // The name the job gave it, so a copied file keeps its source's name (orders-2026-11.csv). Two runs never share
        // one in a version: run.py names a run's parts for the run (part-0-<run id>.parquet), and an append bringing a name
        // the dataset already has is refused (TransactionRepository.registerFile), never put over the earlier file.
        const logicalPath = filename;

        if (format !== 'parquet') {
            const raw: Storage.File = { format, key, bytes, rowCount: null };

            return this.repository.registerFile(principal, datasetRid, transactionRid, logicalPath, raw);
        }

        const inferred = await this.duckdb.describeParquet(this.lake.url(key));

        const file: Storage.File = {
            format:   'parquet',
            key,
            bytes,
            rowCount: inferred.rowCount,
        };

        await this.repository.registerFile(principal, datasetRid, transactionRid, logicalPath, file);
    }



    // 404 unless the transaction is this dataset's, 409 unless it's still open: a file is only ever uploaded into an
    // open one, never over a version's.
    public async assertOpen(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
    ): Promise<void> {
        await this.repository.assertOpen(principal, datasetRid, transactionRid);
    }



    // These open transactions, each with the files it adds: what the new views they bring come from.
    public async getCommittingMany(
        principal:    Principal,
        transactions: Record<Dataset.Rid, Transaction.Rid>,
    ): Promise<CommittingTransaction[]> {
        return this.repository.getCommittingMany(principal, this.getAddresses(transactions));
    }



    public async getIncrementalCursor(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        column:     string,
        branch = Foundations.MAIN_BRANCH,
    ): Promise<string | null> {
        return this.repository.getIncrementalCursor(principal, datasetRid, column, branch);
    }



    public async getIncrementalCursors(
        principal: Principal,
        columns:   Record<Dataset.Rid, string>,
        branch = Foundations.MAIN_BRANCH,
    ): Promise<Record<Dataset.Rid, string | null>> {

        const datasets = Object.entries(columns).map(([datasetRid, column]) => ({
            datasetRid: datasetRid as Dataset.Rid,
            column,
        }));

        return this.repository.getIncrementalCursors(principal, datasets, branch);
    }



    public async getLatestMany(
        principal:   Principal,
        datasetRids: Dataset.Rid[],
        branch = Foundations.MAIN_BRANCH,
    ): Promise<Record<Dataset.Rid, Transaction | null>> {
        return this.repository.getLatestMany(principal, datasetRids, branch);
    }



    // Not gated: a user reads it through `catalog.datasets.getHistory`, which is.
    public async getHistory(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        branch:     Foundations.Branch,
        offset:     number,
        limit:      number,
    ): Promise<Catalog.API.Dataset.GetHistory.Entry[]> {
        return this.repository.getHistory(principal, datasetRid, branch, offset, limit);
    }



    public async abortMany(principal: Principal, transactions: Record<Dataset.Rid, Transaction.Rid>): Promise<void> {
        await this.repository.abortMany(principal, this.getAddresses(transactions));
    }



    public async abort(principal: Principal, datasetRid: Dataset.Rid, transactionRid: Transaction.Rid): Promise<void> {
        await this.repository.abort(principal, datasetRid, transactionRid);
    }



    // A version's files. Not gated: a user reads a version through `catalog.datasets.version`, which is; the callers
    // here have checked already.
    public async getVersionFiles(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        branch:     Foundations.Branch,
        sequence?:  Dataset.Sequence,
    ): Promise<Omit<Catalog.Version, 'schema'>> {
        return this.repository.getVersionFiles(principal, datasetRid, branch, sequence);
    }



    public async abortStale(principal: Principal.Service, hours: number): Promise<Transaction.Rid[]> {
        return this.repository.abortStale(principal, hours);
    }



    public async getRecentlyAborted(
        principal: Principal.Service,
        days:      number,
    ): Promise<Pick<CatalogDB.Transaction.Row, 'rid' | 'dataset_rid'>[]> {
        return this.repository.getRecentlyAborted(principal, days);
    }



    // Addressed by dataset, as callers hold them; the repository matches each transaction with its dataset.
    private getAddresses(
        transactions: Record<Dataset.Rid, Transaction.Rid>,
    ): { datasetRid: Dataset.Rid; rid: Transaction.Rid }[] {

        return Object.entries(transactions).map(([datasetRid, rid]) => ({
            datasetRid: datasetRid as Dataset.Rid,
            rid,
        }));
    }



    // Stored exactly as it came. A Parquet file's footer gives its rows.
    private async storeUpload(
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
        filename:       string,
        stream:         Readable,
    ): Promise<Storage.File> {

        const format = Storage.File.formatOf(filename)!;
        const key    = Dataset.getStorageKey(datasetRid, transactionRid, filename);

        const stored = await this.lake.upload(key, stream, CONTENT_TYPES[format]);

        if (stored.bytes === 0)
            throw new BadRequestException(`${filename} is empty`);

        const file = {
            key,
            bytes: stored.bytes,
        };

        if (format !== 'parquet')
            return { ...file, format, rowCount: null };

        const inferred = await this.duckdb.describeParquet(this.lake.url(key));

        return { ...file, format, rowCount: inferred.rowCount };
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
