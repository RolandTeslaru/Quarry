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
import { DuckDb } from '../../storage/duckdb';
import { type IncomingFile, assertSameFormat, getReason, requireFormat } from '../../storage/files';
import { CatalogDB } from '../../catalog.db';
import { TransactionRepository } from './transaction.repository';
import { TransactionWriter } from './transaction-writer';
import { Write } from './write.decorator';

import DurableEvent  = Catalog.DurableEvent;
import TabularSchema = Catalog.TabularSchema;
import Transaction   = Catalog.Transaction;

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
    readonly schema: TabularSchema | null;
}

// The dataset write protocol: open → upload under `Dataset.getStoragePrefix` →
// registerChanges → commit, or abort. Reached as CatalogService's `transactions`. Every write
// to the lake is here: a person's upload, a job's files, a schema edit, another application's
// `writeFrom…`. Reading files is DatasetService's.
//
// Writers only ever add files. Nothing here deletes bytes: a `remove` only
// drops a logical path from the view, and the transaction sweep alone deletes objects.
//
// A transaction is always addressed through its dataset (datasetRid, then
// transactionRid): RLS needs write on that dataset for every step, and
// @Transactional checks it's live; the repository 404s if the transaction isn't
// that dataset's.
@Injectable()
export class TransactionService {

    constructor(
        private readonly gatekeeper: GatekeeperService,
        private readonly repository: TransactionRepository,
        private readonly lake:       Lake,
        private readonly duckdb:     DuckDb,
        @InjectDurableEvent(DurableEvent.DatasetUpdated)
        private readonly durableDatasetUpdatedEvent: DurableEventHandle<typeof DurableEvent.DatasetUpdated>,
    ) {}

    // A transaction written as one chain, run by its commit():
    // `begin(principal, rid, 'append', provenance).writeFromJsonToParquet(…).commit()`.
    public begin(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        type:       Transaction.Type,
        provenance: Transaction.Provenance,
    ): TransactionWriter {
        return new TransactionWriter(this, principal, datasetRid, type, provenance);
    }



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



    // Adds stored files to the transaction (or removes logical paths from the view).
    public async registerChanges(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
        changes:        Transaction.FileChange[],
    ): Promise<void> {
        await this.repository.registerChanges(principal, datasetRid, transactionRid, changes);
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

        await this.registerChanges(principal, datasetRid, transactionRid, [{
            op:          'add',
            logicalPath: filename,
            key,
            bytes:       stored.bytes,
            format:      'json',
            rowCount:    null,
        }]);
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
    ): Promise<TabularSchema | null> {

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
            const stored = await this.storeUpload(datasetRid, transaction.rid, filename, file.stream);
            const { added, schema: inferred } = stored;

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



    // A file a job uploaded. Parquet: its footer gives its columns and rows, and proves it's Parquet. CSV or JSON: a
    // raw file, stored as it came, with no schema until one is applied to the dataset.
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
        // one in a view: run.py names a run's parts for the run (part-0-<run id>.parquet), and an append bringing a name
        // the dataset already has is refused (TransactionRepository.registerFile), never put over the earlier file.
        const logicalPath = filename;

        if (format !== 'parquet') {
            const raw: AddedFile = { op: 'add', logicalPath, format, key, bytes, rowCount: null };

            return this.repository.registerFile(principal, datasetRid, transactionRid, raw, null);
        }

        const inferred = await this.duckdb.describeParquet(this.lake.url(key));

        const file: AddedFile = {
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
    public async setSchema(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        schema:     TabularSchema,
    ): Promise<Dataset.Sequence> {

        const view = await this.resolveView(principal, datasetRid, BRANCH);

        if (view.files.length === 0)
            throw new BadRequestException('The dataset has no files to describe yet');

        assertSameFormat(view, schema);

        const urls  = view.files.map((file) => this.lake.url(file.key));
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



    // A transaction with no file changes that takes the schema away: from its version on, the files read as raw files
    // again, as they came. The versions before it keep theirs.
    public async removeSchema(principal: Principal, datasetRid: Dataset.Rid): Promise<Dataset.Sequence> {

        const transaction = await this.open(principal, datasetRid, 'update', { type: 'user-schema-edit' });

        try {
            const removal = { rid: transaction.rid, datasetRid, schema: null, schemaRemoved: true };

            const [committed] = await this.repository.commitMany(principal, [removal]);

            await this.durableDatasetUpdatedEvent.relay();

            return committed.sequence!;
        }
        catch (error) {
            await this.abandon('catalog.transaction.removeSchema', datasetRid, transaction.rid);

            throw error;
        }
    }



    // A schema for the dataset's files, as DuckDB reads the first of them: a CSV's dialect and columns, a JSON file's
    // fields, a Parquet file's own columns. What Apply schema starts from; nothing is saved.
    public async detectSchema(principal: Principal, datasetRid: Dataset.Rid): Promise<TabularSchema> {

        const view  = await this.resolveView(principal, datasetRid, BRANCH);
        const first = view.files[0];

        if (!first)
            throw new BadRequestException('The dataset has no files to describe yet');

        switch (first.format) {

            case 'csv':
                return this.sniffCsv(first.key);

            case 'json':
                return this.sniffJson(first.key);

            case 'parquet': {
                const inferred = await this.duckdb.describeParquet(this.lake.url(first.key));

                return inferred.schema;
            }
        }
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



    public async commit(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
        schema:         TabularSchema | null,
    ): Promise<Transaction> {
        const committed = await this.repository.commit(principal, datasetRid, transactionRid, schema);

        await this.durableDatasetUpdatedEvent.relay();

        return committed;
    }



    // Commits with the schema its files staged (registerFile, writeFromJsonToParquet): none, for raw files.
    public async commitStaged(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
    ): Promise<Transaction> {
        const committed = await this.repository.commit(principal, datasetRid, transactionRid);

        await this.durableDatasetUpdatedEvent.relay();

        return committed;
    }



    public async commitMany(
        principal:          Principal,
        transactions:       Record<Dataset.Rid, Transaction.Rid>,
        incrementalCursors: Record<Dataset.Rid, string | null> = {},
    ): Promise<void> {

        const committing = this.getAddresses(transactions).map((address) => ({
            ...address,
            cursor: incrementalCursors[address.datasetRid],
        }));

        await this.repository.commitMany(principal, committing);
        await this.durableDatasetUpdatedEvent.relay();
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



    public async getSchemas(
        principal:   Principal,
        datasetRids: Dataset.Rid[],
        branch = Foundations.MAIN_BRANCH,
    ): Promise<Record<Dataset.Rid, TabularSchema | null>> {
        return this.repository.getSchemas(principal, datasetRids, branch);
    }



    public async abortMany(principal: Principal, transactions: Record<Dataset.Rid, Transaction.Rid>): Promise<void> {
        await this.repository.abortMany(principal, this.getAddresses(transactions));
    }



    public async abort(principal: Principal, datasetRid: Dataset.Rid, transactionRid: Transaction.Rid): Promise<void> {
        await this.repository.abort(principal, datasetRid, transactionRid);
    }



    // Not gated: a user reads a view through `catalog.datasets.view`, which is; the callers here have checked already.
    public async resolveView(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        branch:     Foundations.Branch,
        sequence?:  Dataset.Sequence,
    ): Promise<Dataset.View> {
        return this.repository.resolveView(principal, datasetRid, branch, sequence);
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
        schema:         TabularSchema | null,
    ): Promise<TabularSchema | null> {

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
        schema:         TabularSchema | null,
    ): Promise<TabularSchema | null> {

        const current = await this.resolveView(principal, datasetRid, BRANCH);
        const { logicalPath, format } = added;

        if (current.files.some((existing) => existing.logicalPath === logicalPath)) {
            const message = `The dataset already has a file named ${logicalPath} — `
                          + 'upload as a snapshot to replace its files';

            throw new ConflictException(message);
        }

        if (current.files.length === 0)
            return this.snapshot(principal, datasetRid, transactionRid, added, schema);

        if (current.files.some((existing) => existing.format !== format)) {
            const message = `${logicalPath} is ${format}, the dataset's files are ${current.files[0]!.format} — `
                          + 'upload it as a snapshot to replace them';

            throw new BadRequestException(message);
        }

        // Raw files: the same format is all there is to match.
        if (!current.schema || !schema) {
            await this.registerChanges(principal, datasetRid, transactionRid, [added]);
            await this.commit(principal, datasetRid, transactionRid, null);

            return null;
        }

        if (!sameShape(current.schema, schema)) {
            const message = `${logicalPath} doesn't match the dataset's columns or format — `
                          + 'upload it as a snapshot to replace the schema';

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



    // A CSV's dialect and columns, as DuckDB sniffs them.
    private sniffCsv(key: Storage.File.Key): Promise<TabularSchema> {

        const location = this.lake.url(key);
        const query    = `SELECT Delimiter, Quote, Escape, HasHeader, Columns FROM sniff_csv(${literal(location)})`;

        return this.duckdb.with(async (connection) => {

            const result  = await connection.runAndReadAll(query);
            const sniffed = result.getRowObjectsJS()[0]!;

            const sniffedColumns = sniffed.Columns as { name: string; type: string }[];

            const columns: TabularSchema.Column[] = sniffedColumns.map((column) => ({
                name:     column.name,
                type:     toColumnType(column.type),
                nullable: true,
            }));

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

    // A JSON file's fields, as DuckDB detects them from its documents: a nested object or array as a string, its JSON
    // text.
    private sniffJson(key: Storage.File.Key): Promise<TabularSchema> {

        const location = this.lake.url(key);
        const query    = `DESCRIBE SELECT * FROM read_json(${literal(location)}, format = 'auto')`;

        return this.duckdb.with(async (connection) => {

            const result = await connection.runAndReadAll(query);

            const columns: TabularSchema.Column[] = result.getRowObjectsJS().map((row) => ({
                name:     String(row.column_name),
                type:     toColumnType(String(row.column_type)),
                nullable: true,
            }));

            return { columns, reader: { format: 'json' } };
        });
    }
}



// DuckDB reports "no quote/escape character" as "(empty)".
function character(value: unknown): string {

    if (value === '(empty)' || value === null || value === undefined)
        return '';

    return String(value);
}


// Same format, same column names in the same order. Types may differ: appended files are read with the dataset's
// schema.
function sameShape(dataset: TabularSchema, file: TabularSchema): boolean {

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
