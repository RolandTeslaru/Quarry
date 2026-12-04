import { createReadStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Catalog, Dataset, Foundations, Storage } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { DurableEventHandle, InjectDurableEvent } from '@quarry/platform-kernel/infra/durable';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { literal, scan, toColumnType } from '@quarry/integrations/core/duckdb';
import { DuckDb } from '../catalog/storage/duckdb';
import { type IncomingFile, assertSameFormat, getReason, requireFormat } from '../catalog/storage/files';
import { CatalogDB } from '../catalog/catalog.db';
import { TransactionRepository } from './transaction.repository';
import { TransactionWriter } from './transaction-writer';
import { Write } from './write.decorator';

import ColumnSchema = Catalog.ColumnSchema;
import Transaction = Catalog.Transaction;

// Datasets have no other branches yet.
const BRANCH = Foundations.MAIN_BRANCH;

// setSchema reads this many rows to prove the new types parse.
const SCHEMA_CHECK_ROWS = 100;

const CONTENT_TYPES: Record<Storage.File.Format, string> = {
    parquet: 'application/vnd.apache.parquet',
    csv:     'text/csv',
    json:    'application/json',
};

type AddedFile = Extract<Transaction.FileChange, { op: 'add' }>;

interface StoredUpload {
    readonly added:  AddedFile;
    readonly schema: ColumnSchema | null;
}

/**
 * The dataset write protocol: open → upload under `Dataset.getStoragePrefix` →
 * registerChanges → commit, or abort. Its own module (TransactionModule), beside Catalog;
 * other services inject TransactionService. Every write to the lake is here: a person's
 * upload, a job's files, a schema edit, another application's `writeFrom…`. Reading files
 * is CatalogService's.
 *
 * Writers only ever add files. Nothing here deletes bytes: a `remove` only
 * drops a logical path from the view, and the transaction sweep alone deletes objects.
 *
 * A transaction is always addressed through its dataset (datasetRid, then
 * transactionRid): RLS needs write on that dataset for every step, and
 * @Transactional checks it's live; the repository 404s if the transaction isn't
 * that dataset's.
 */
@Injectable()
export class TransactionService {

    constructor(
        private readonly gatekeeper: GatekeeperService,
        private readonly repository: TransactionRepository,
        private readonly lake:       Lake,
        private readonly duckdb:     DuckDb,
        @InjectDurableEvent(Catalog.DurableEvent.DatasetUpdated)
        private readonly durableDatasetUpdatedEvent: DurableEventHandle<typeof Catalog.DurableEvent.DatasetUpdated>,
    ) {}

    /**
     * A transaction written as one chain, run by its commit():
     * `begin(principal, rid, 'append', provenance).writeFromJsonToParquet(…).commit()`.
     */
    begin(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        type:       Catalog.Transaction.Type,
        provenance: Catalog.Transaction.Provenance,
    ): TransactionWriter {
        return new TransactionWriter(this, principal, datasetRid, type, provenance);
    }

    async open(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        type:       Catalog.Transaction.Type,
        provenance: Catalog.Transaction.Provenance,
        branch = Foundations.MAIN_BRANCH,
    ): Promise<Catalog.Transaction> {
        const row = await this.repository.open(principal, datasetRid, {
            rid:        Catalog.Transaction.createRid(),
            branch,
            type,
            provenance,
        });

        return CatalogDB.Transaction.toDomain(row);
    }

    /**
     * One leased transaction on each dataset, in one database transaction: all open, or none (a dataset already
     * being written is a 409). Its writer renews them (`heartbeatBatch`) until it commits or aborts them. Their
     * provenance is the opener's token's — a Forge job's — or else a person's, through this API.
     */
    public async openBatch(
        principal: Principal.User,
        openings:  Record<Dataset.Rid, Catalog.Transaction.Opening>,
        branch = Foundations.MAIN_BRANCH,
    ): Promise<Catalog.Transaction[]> {

        const provenance = principal.provenance ?? { type: 'user-api' };

        const rows = await this.repository.openBatch(
            principal, 
            branch, 
            Object.entries(openings).map(([datasetRid, opening]) => ({
                rid:               Catalog.Transaction.createRid(),
                datasetRid:        datasetRid as Dataset.Rid,
                type:              opening.type,
                provenance,
                incrementalColumn: opening.type === 'append' ? opening.incrementalColumn : null,
            }))
        )

        return rows.map(CatalogDB.Transaction.toDomain);
    }



    /** Renews their leases, all or none: 409 once one has lapsed or finished. */
    public async heartbeatBatch(principal: Principal, transactions: Record<Dataset.Rid, Catalog.Transaction.Rid>): Promise<void> {
        await this.repository.heartbeatBatch(principal, this.getAddresses(transactions));
    }

    /** Adds stored files to the transaction (or removes logical paths from the view). */
    async registerChanges(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Catalog.Transaction.Rid,
        changes:        Catalog.Transaction.FileChange[],
    ): Promise<void> {
        await this.repository.registerChanges(principal, datasetRid, transactionRid, changes);
    }

    /**
     * Writes these values into an open transaction as one JSON Lines file (`filename`, a .jsonl name), one value per
     * line: a raw file with no schema, which a transform reads with files().
     */
    @Write()
    async writeFromJson(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Catalog.Transaction.Rid,
        filename:       string,
        values:         unknown[],
    ): Promise<void> {

        const key   = Dataset.getStorageKey(datasetRid, transactionRid, filename);
        const lines = values.map(value => JSON.stringify(value)).join('\n');

        const stored = await this.lake.upload(key, Readable.from([lines]), CONTENT_TYPES.json);

        await this.registerChanges(principal, datasetRid, transactionRid, [{
            op:          'add',
            logicalPath: filename,
            key,
            bytes:       stored.bytes,
            format:      'json',
            rowCount:    null,
        }]);
    }

    /**
     * Writes these values into an open transaction as one Parquet file (`filename`, a .parquet name), its columns
     * inferred from the values by DuckDB. An object inside a value becomes a struct with every key any value has, so
     * a missing key reads as null: pass one whose missing keys matter (an edit's properties) as a JSON string.
     */
    @Write()
    async writeFromJsonToParquet(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Catalog.Transaction.Rid,
        filename:       string,
        values:         unknown[],
    ): Promise<void> {

        const key  = Dataset.getStorageKey(datasetRid, transactionRid, filename);
        const json = path.join(os.tmpdir(), `${transactionRid}-${filename}.jsonl`);
        const file = path.join(os.tmpdir(), `${transactionRid}-${filename}`);

        try {
            // JSON Lines on disk, converted to Parquet beside it, then stored and described.
            await fs.writeFile(json, values.map(value => JSON.stringify(value)).join('\n'));

            await this.duckdb.with(connection => connection.run(
                `COPY (SELECT * FROM read_json(${literal(json)}, format = 'newline_delimited')) TO ${literal(file)} (FORMAT parquet)`,
            ));

            const stored = await this.lake.upload(key, createReadStream(file), CONTENT_TYPES.parquet);

            await this.registerFile(principal, datasetRid, transactionRid, filename, stored.bytes);
        }
        finally {
            await fs.rm(json, { force: true });
            await fs.rm(file, { force: true });
        }
    }

    // Files in, rows out (Foundry's model): an uploaded file is stored exactly as it came, in one transaction, and the
    // dataset's schema says how to read it. In order:
    //
    //   1. Open the transaction (snapshot or append): RLS answers whether the principal may write here at all,
    //      before anything about the file is.
    //   2. Store the file and infer its schema: CSV is sniffed by DuckDB, Parquet describes itself, JSON is a raw
    //      file with none.
    //   3. Snapshot: the file and its schema replace the dataset's. Append: it joins the dataset's files, if its
    //      format and columns match theirs.
    //   4. On any failure, drain the request and abort the transaction.
    //
    // The dataset's schema after it: none, for raw files.
    public async upload(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        mode:       'snapshot' | 'append',
        file:       IncomingFile,
    ): Promise<ColumnSchema | null> {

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
            const { added, schema: inferred } = await this.storeUpload(datasetRid, transaction.rid, filename, file.stream);

            if (mode === 'append')
                return await this.append(principal, datasetRid, transaction.rid, added, inferred);

            return await this.snapshot(principal, datasetRid, transaction.rid, added, inferred);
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



    // A file a job uploaded: its footer gives its columns and rows, and proves it's Parquet.
    async registerFile(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
        filename:       string,
        bytes:          number,
    ): Promise<void> {

        const key      = Dataset.getStorageKey(datasetRid, transactionRid, filename);
        const inferred = await this.duckdb.describeParquet(this.lake.url(key));

        // Unique per transaction: runs name their files alike, and a later append mustn't replace an earlier one.
        const logicalPath = `${transactionRid}/${filename}`;

        const file: Transaction.FileChange = {
            op:       'add',
            logicalPath,
            format:   'parquet',
            key,
            bytes,
            rowCount: inferred.rowCount,
        };

        await this.repository.registerFile(principal, datasetRid, transactionRid, file, inferred.schema);
    }



    // A transaction with no file changes. Reading the first rows proves the new types parse before it commits.
    public async setSchema(principal: Principal, datasetRid: Dataset.Rid, schema: ColumnSchema): Promise<Dataset.Sequence> {

        const view = await this.resolveView(principal, datasetRid, BRANCH);

        if (view.files.length === 0)
            throw new BadRequestException('The dataset has no files to describe yet');

        assertSameFormat(view, schema);

        const urls  = this.getFileUrls(view);
        const table = scan(schema, urls);
        const query = `SELECT * FROM ${table} LIMIT ${SCHEMA_CHECK_ROWS}`;

        try {
            await this.duckdb.with((connection) => connection.run(query));
        }
        catch (error) {
            throw new BadRequestException(`The files don't read with this schema: ${getReason(error)}`);
        }

        const transaction = await this.open(principal, datasetRid, 'update', { type: 'user-schema-edit' });

        try {
            const committed = await this.commit(principal, datasetRid, transaction.rid, schema);

            return committed.sequence!;
        }
        catch (error) {
            await this.abandon('catalog.transaction.setSchema', datasetRid, transaction.rid);

            throw error;
        }
    }



    /**
     * 404 unless the transaction is this dataset's, 409 unless it's still open: a file is only ever uploaded into an
     * open one, never over a version's.
     */
    async assertOpen(principal: Principal, datasetRid: Dataset.Rid, transactionRid: Catalog.Transaction.Rid): Promise<void> {
        await this.repository.assertOpen(principal, datasetRid, transactionRid);
    }

    async commit(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Catalog.Transaction.Rid,
        schema:         Catalog.ColumnSchema | null,
    ): Promise<Catalog.Transaction> {
        const committed = await this.repository.commit(principal, datasetRid, transactionRid, schema);

        await this.durableDatasetUpdatedEvent.relay();

        return committed;
    }

    /** Commits with the schema its files staged (registerFile, writeFromJsonToParquet): none, for raw files. */
    async commitStaged(principal: Principal, datasetRid: Dataset.Rid, transactionRid: Catalog.Transaction.Rid): Promise<Catalog.Transaction> {
        const committed = await this.repository.commitStaged(principal, datasetRid, transactionRid);

        await this.durableDatasetUpdatedEvent.relay();

        return committed;
    }

    /** Commits these open transactions in one database transaction, each with the schema staged on it and, if incremental, how far it got. */
    public async commitBatch(
        principal:          Principal,
        transactions:       Record<Dataset.Rid, Catalog.Transaction.Rid>,
        incrementalCursors: Catalog.Transaction.Incremental.Cursors = {},
    ): Promise<void> {

        const committing = [];

        for (const address of this.getAddresses(transactions))
            committing.push({ ...address, incrementalCursor: incrementalCursors[address.datasetRid] });

        await this.repository.commitBatch(principal, committing);
        await this.durableDatasetUpdatedEvent.relay();
    }

    /** How far each dataset's incremental writer got: its cursor. */
    async getIncrementalCursors(principal: Principal, datasetRids: Dataset.Rid[], branch = Foundations.MAIN_BRANCH): Promise<Catalog.Transaction.Incremental.Cursors> {
        return this.repository.getIncrementalCursors(principal, datasetRids, branch);
    }

    /** Each dataset's newest committed transaction: its current version, and what wrote it. Null if it has none. */
    async getLatestMany(principal: Principal, datasetRids: Dataset.Rid[], branch = Foundations.MAIN_BRANCH): Promise<Record<Dataset.Rid, Catalog.Transaction | null>> {
        return this.repository.getLatestMany(principal, datasetRids, branch);
    }

    /** Each dataset's current schema, as its view reads it. Null with nothing committed, for raw files, for a trashed dataset, or one the caller can't read. */
    async getSchemas(principal: Principal, datasetRids: Dataset.Rid[], branch = Foundations.MAIN_BRANCH): Promise<Record<Dataset.Rid, Catalog.ColumnSchema | null>> {
        return this.repository.getSchemas(principal, datasetRids, branch);
    }

    /** Aborts the open ones among these, in one database transaction; finished ones are skipped, so it's safe to repeat. */
    public async abortBatch(principal: Principal, transactions: Record<Dataset.Rid, Catalog.Transaction.Rid>): Promise<void> {
        await this.repository.abortBatch(principal, this.getAddresses(transactions));
    }

    /** Works on a trashed dataset — aborting is how a writer cleans up after one. */
    async abort(principal: Principal, datasetRid: Dataset.Rid, transactionRid: Catalog.Transaction.Rid): Promise<void> {
        await this.repository.abort(principal, datasetRid, transactionRid);
    }

    /**
     * The file set at `sequence` (default: the branch's head). Not gated: a user reads a view through
     * `catalog.view`, which is; the callers here have checked already.
     */
    async resolveView(principal: Principal, datasetRid: Dataset.Rid, branch: Foundations.Branch, sequence?: Dataset.Sequence): Promise<Dataset.View> {
        return this.repository.resolveView(principal, datasetRid, branch, sequence);
    }

    /** Aborts transactions left open longer than `hours`; returns their RIDs. */
    async abortStale(principal: Principal.Service, hours: number): Promise<Catalog.Transaction.Rid[]> {
        return this.repository.abortStale(principal, hours);
    }

    /** Transactions aborted within the last `days` — their storage prefixes are swept (idempotently). */
    async getRecentlyAborted(principal: Principal.Service, days: number): Promise<Pick<CatalogDB.Transaction.Row, 'rid' | 'dataset_rid'>[]> {
        return this.repository.recentlyAborted(principal, days);
    }



    // Addressed by dataset, as callers hold them; the repository matches each transaction with its dataset.
    private getAddresses(transactions: Record<Dataset.Rid, Catalog.Transaction.Rid>): { datasetRid: Dataset.Rid; rid: Catalog.Transaction.Rid }[] {

        const addresses = [];

        for (const [datasetRid, rid] of Object.entries(transactions))
            addresses.push({ datasetRid: datasetRid as Dataset.Rid, rid });

        return addresses;
    }



    // Stored exactly as it came. JSON is a raw file with no schema: a transform reads it.
    private async storeUpload(
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
        filename:       string,
        stream:         Readable,
    ): Promise<StoredUpload> {

        const format = Storage.File.formatOf(filename)!;
        const key    = Dataset.getStorageKey(datasetRid, transactionRid, filename);

        const stored = await this.lake.upload(key, stream, CONTENT_TYPES[format]);

        if (stored.bytes === 0)
            throw new BadRequestException(`${filename} is empty`);

        const file = {
            op:          'add' as const,
            logicalPath: filename,
            key,
            bytes:       stored.bytes,
        };

        switch (format) {

            case 'json':
                return {
                    added:  { ...file, format, rowCount: null },
                    schema: null,
                };

            case 'csv': {
                const schema = await this.sniffCsv(key);

                return {
                    added:  { ...file, format, rowCount: null },
                    schema,
                };
            }

            case 'parquet': {
                const inferred = await this.duckdb.describeParquet(this.lake.url(key));

                return {
                    added:  { ...file, format, rowCount: inferred.rowCount },
                    schema: inferred.schema,
                };
            }
        }
    }



    // The file replaces the dataset's files, and its own schema becomes the dataset's: none, for a raw file.
    private async snapshot(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
        added:          AddedFile,
        schema:         ColumnSchema | null,
    ): Promise<ColumnSchema | null> {

        await this.registerChanges(principal, datasetRid, transactionRid, [added]);
        await this.commit(principal, datasetRid, transactionRid, schema);

        return schema;
    }



    // The file joins the dataset's files under a new name, in their format. A tabular one is read with the
    // dataset's schema, so its dialect and columns must match too. The dataset's first file sets the schema.
    private async append(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
        added:          AddedFile,
        schema:         ColumnSchema | null,
    ): Promise<ColumnSchema | null> {

        const current = await this.resolveView(principal, datasetRid, BRANCH);
        const { logicalPath, format } = added;

        if (current.files.some((existing) => existing.logicalPath === logicalPath)) {
            const message = `The dataset already has a file named ${logicalPath} — upload as a snapshot to replace its files`;

            throw new ConflictException(message);
        }

        if (current.files.length === 0)
            return this.snapshot(principal, datasetRid, transactionRid, added, schema);

        if (current.files.some((existing) => existing.format !== format)) {
            const message = `${logicalPath} is ${format}, the dataset's files are ${current.files[0]!.format} — upload it as a snapshot to replace them`;

            throw new BadRequestException(message);
        }

        // Raw files: the same format is all there is to match.
        if (!current.schema || !schema) {
            await this.registerChanges(principal, datasetRid, transactionRid, [added]);
            await this.commit(principal, datasetRid, transactionRid, null);

            return null;
        }

        if (!sameShape(current.schema, schema)) {
            const message = `${logicalPath} doesn't match the dataset's columns or format — upload it as a snapshot to replace the schema`;

            throw new BadRequestException(message);
        }

        await this.registerChanges(principal, datasetRid, transactionRid, [added]);
        await this.commit(principal, datasetRid, transactionRid, null);       // null: the schema stays

        return current.schema;
    }



    // A failed abort is left to the stale-transaction sweep: the caller's own error is the one to report.
    private async abandon(caller: string, datasetRid: Dataset.Rid, transactionRid: Transaction.Rid): Promise<void> {

        const self = Principal.SELF(caller);

        try {
            await this.abort(self, datasetRid, transactionRid);
        }
        catch {}
    }



    // A version's files, as DuckDB reads them: setSchema checks the new types against them.
    private getFileUrls(view: Dataset.View): string[] {
        return view.files.map((file) => this.lake.url(file.key));
    }



    // A CSV's dialect and columns, as DuckDB sniffs them.
    private sniffCsv(key: Storage.File.Key): Promise<ColumnSchema> {

        const location = this.lake.url(key);
        const query    = `SELECT Delimiter, Quote, Escape, HasHeader, Columns FROM sniff_csv(${literal(location)})`;

        return this.duckdb.with(async (connection) => {

            const result  = await connection.runAndReadAll(query);
            const sniffed = result.getRowObjectsJS()[0]!;

            const columns: ColumnSchema.Column[] = [];

            for (const column of sniffed.Columns as { name: string; type: string }[]) {
                columns.push({
                    name:     column.name,
                    type:     toColumnType(column.type),
                    nullable: true,
                });
            }

            return {
                columns,
                reader: {
                    format:    'csv',
                    delimiter: String(sniffed.Delimiter),
                    quote:     character(sniffed.Quote),
                    escape:    character(sniffed.Escape),
                    header:    Boolean(sniffed.HasHeader),
                },
            };
        });
    }
}



// DuckDB reports "no quote/escape character" as "(empty)".
function character(value: unknown): string {

    if (value === '(empty)' || value === null || value === undefined)
        return '';

    return String(value);
}


// Same format, same column names in the same order. Types may differ: appended files are read with the dataset's schema.
function sameShape(dataset: ColumnSchema, file: ColumnSchema): boolean {

    if (dataset.reader.format !== file.reader.format)
        return false;

    if (dataset.reader.format === 'csv' && file.reader.format === 'csv') {
        if (dataset.reader.delimiter !== file.reader.delimiter || dataset.reader.header !== file.reader.header)
            return false;
    }

    if (dataset.columns.length !== file.columns.length)
        return false;

    return dataset.columns.every((column, index) => column.name === file.columns[index]!.name);
}
