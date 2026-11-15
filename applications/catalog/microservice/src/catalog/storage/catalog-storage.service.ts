import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import * as path from 'node:path';
import type { Readable } from 'node:stream';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Catalog, Dataset, Foundations, Storage } from '@quarry/shared/domain';
import { identifier, literal, scan, toColumnType } from '@quarry/integrations/core/duckdb';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { FileStorage } from '@quarry/platform-kernel/infra/file-storage';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { Audit } from '@quarry/platform-kernel/services/Audit/audit.decorator';
import { AuditService } from '@quarry/platform-kernel/services/Audit/audit.service';
import { DatasetRepository } from '../dataset.repository';
import { TransactionService } from '../../transaction/transaction.service';
import { DuckDb } from './duckdb';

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


// A sample written for one response: where it is, and which version it came from.
export interface DatasetSample {
    readonly file:     string;
    readonly sequence: Dataset.Sequence;
}

// A file as it arrives in a multipart request: read once, as a stream.
export interface IncomingFile {
    readonly filename: string;
    readonly stream:   Readable;
}

type AddedFile = Extract<Transaction.FileChange, { op: 'add' }>;

interface StoredUpload {
    readonly added:  AddedFile;
    readonly schema: ColumnSchema | null;
}

interface Inferred {
    readonly schema:   ColumnSchema;
    readonly rowCount: number | null;
}


// Files in, rows out (Foundry's model): an uploaded file is stored exactly as it came, in one transaction, and the
// dataset's schema says how to read it. Catalog's own: its controller and CatalogService. upload() in order:
//
//   1. Open the transaction (snapshot or append): RLS answers whether the principal may write here at all,
//      before anything about the file is.
//   2. Store the file and infer its schema: CSV is sniffed by DuckDB, Parquet describes itself, JSON is a raw
//      file with none.
//   3. Snapshot: the file and its schema replace the dataset's. Append: it joins the dataset's files, if its
//      format and columns match theirs.
//   4. On any failure, drain the request and abort the transaction.
//
// Jobs write through signed URLs and registerFile. Reads query the latest view with DuckDB. Writes are RLS's
// (write on the dataset); reads are gated, since they hand out file contents.
@Injectable()
export class CatalogStorage {

    constructor(
        private readonly gatekeeper:        GatekeeperService,
        public readonly audit:              AuditService,
        private readonly transactions:      TransactionService,
        private readonly datasetRepository: DatasetRepository,
        private readonly storage:           FileStorage,
        private readonly duckdb:            DuckDb,
    ) {}



    public async upload(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        mode:       'snapshot' | 'append',
        file:       IncomingFile,
    ): Promise<Catalog.API.Dataset.Upload.Response> {

        const filename = requireFormat(file);

        let transaction: Transaction;

        try {
            transaction = await this.transactions.open(principal, datasetRid, mode, { type: 'user-upload', filename });
        }
        catch (error) {
            file.stream.resume();       // drain the upload, or the request never ends
            throw error;
        }

        try {
            const { added, schema: inferred } = await this.storeUpload(datasetRid, transaction.rid, filename, file.stream);

            let schema: ColumnSchema | null;

            if (mode === 'append')
                schema = await this.append(principal, datasetRid, transaction.rid, added, inferred);
            else
                schema = await this.snapshot(principal, datasetRid, transaction.rid, added, inferred);

            const dataset = await this.datasetRepository.get(principal, datasetRid);

            return {
                dataset: dataset!,
                schema,
            };
        }
        catch (error) {
            file.stream.resume();       // drain what's left, or the request never ends

            await this.abandon('catalog.storage.upload', datasetRid, transaction.rid);

            throw error;
        }
    }



    // A random sample of the latest view, as a Parquet file in the temp directory: the caller streams and deletes it.
    @Audit('read', (rows: number) => ({ op: 'sample', rows }))
    @SecurityGate('read')
    public async sample(principal: Principal, datasetRid: Dataset.Rid, rows: number): Promise<DatasetSample> {

        const view = await this.transactions.resolveView(principal, datasetRid, BRANCH);

        if (view.files.length === 0)
            throw new ConflictException('The dataset has no committed data yet');

        if (!view.schema)
            throw new ConflictException('The dataset holds raw files, with no schema to sample by: a transform reads them with files()');

        const urls    = this.getFileUrls(view);
        const table   = scan(view.schema, urls);
        const columns = getColumnList(view.schema);
        const file    = path.join(os.tmpdir(), `quarry-sample-${randomUUID()}.parquet`);

        const sampled = `SELECT ${columns} FROM ${table} USING SAMPLE reservoir(${rows} ROWS)`;
        const query   = `COPY (${sampled}) TO ${literal(file)} (FORMAT parquet)`;

        await this.duckdb.with((connection) => connection.run(query));

        return {
            file,
            sequence: view.sequence,
        };
    }



    // One version's files, for a job's runtime.
    @Audit('read', (sequence: Dataset.Sequence) => ({ op: 'read-passes', sequence }))
    @SecurityGate('read')
    public async getSignedReadUrls(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        sequence:   Dataset.Sequence,
    ): Promise<Catalog.SignedUrl.Read> {

        const view = await this.transactions.resolveView(principal, datasetRid, BRANCH, sequence);

        const files: Catalog.SignedUrl.Read.File[] = [];

        for (const file of view.files) {
            files.push({
                url:   await this.storage.presignGet(file.key),
                bytes: file.bytes,
            });
        }

        return {
            sequence: view.sequence,
            schema:   view.schema,
            files,
        };
    }



    // A URL that PUTs one file of a job's output into its open transaction, and only an open one.
    @SecurityGate('write')
    public async getSignedWriteUrl(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
        filename:       string,
    ): Promise<string> {

        await this.transactions.assertOpen(principal, datasetRid, transactionRid);

        const key = Dataset.getStorageKey(datasetRid, transactionRid, filename);

        return this.storage.presignPut(key);
    }



    // A file a job uploaded: its footer gives its columns and rows, and proves it's Parquet.
    public async registerFile(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Transaction.Rid,
        filename:       string,
        bytes:          number,
    ): Promise<void> {

        const key      = Dataset.getStorageKey(datasetRid, transactionRid, filename);
        const inferred = await this.describeParquet(key);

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

        await this.transactions.registerFile(principal, datasetRid, transactionRid, file, inferred.schema);
    }



    // RLS alone would answer a discoverer with an empty view.
    @Audit('read', (limit: number) => ({ op: 'preview', limit }))
    @SecurityGate('read')
    public async preview(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        limit:      number,
    ): Promise<Catalog.API.Dataset.Preview.Response> {

        const view = await this.transactions.resolveView(principal, datasetRid, BRANCH);

        if (!view.schema || view.files.length === 0) {
            return {
                schema: view.schema,
                rows:   [],
            };
        }

        const urls    = this.getFileUrls(view);
        const table   = scan(view.schema, urls);
        const columns = getColumnList(view.schema);

        const rows = await this.readRows(`SELECT ${columns} FROM ${table} LIMIT ${limit}`);

        return {
            schema: view.schema,
            rows,
        };
    }



    // Read with a draft schema, nothing committed. Files that don't read this way are a 400 naming why, as in setSchema.
    @Audit('read', (_schema: ColumnSchema, limit: number) => ({ op: 'preview', limit }))
    @SecurityGate('read')
    public async previewWithSchema(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        schema:     ColumnSchema,
        limit:      number,
    ): Promise<Catalog.API.Dataset.PreviewWithSchema.Response> {

        const view = await this.transactions.resolveView(principal, datasetRid, BRANCH);

        if (view.files.length === 0)
            return { schema, rows: [] };

        assertSameFormat(view, schema);

        const urls    = this.getFileUrls(view);
        const table   = scan(schema, urls);
        const columns = getColumnList(schema);

        try {
            const rows = await this.readRows(`SELECT ${columns} FROM ${table} LIMIT ${limit}`);

            return { schema, rows };
        }
        catch (error) {
            throw new BadRequestException(`The files don't read with this schema: ${getReason(error)}`);
        }
    }



    // Each column's nulls and approximate distinct values, in one pass over every file.
    @Audit('read', () => ({ op: 'column-stats' }))
    @SecurityGate('read')
    public async getColumnStats(
        principal:  Principal,
        datasetRid: Dataset.Rid,
    ): Promise<Catalog.API.Dataset.GetColumnStats.Response> {

        const view = await this.transactions.resolveView(principal, datasetRid, BRANCH);

        if (!view.schema || view.files.length === 0) {
            return {
                sequence: view.sequence,
                rowCount: 0,
                columns:  {},
            };
        }

        const measures = ['count(*)'];

        for (const column of view.schema.columns) {
            measures.push(`count(${identifier(column.name)})`);
            measures.push(`approx_count_distinct(${identifier(column.name)})`);
        }

        const urls  = this.getFileUrls(view);
        const table = scan(view.schema, urls);
        const query = `SELECT ${measures.join(', ')} FROM ${table}`;

        const values = await this.duckdb.with(async (connection) => {
            const result = await connection.runAndReadAll(query);

            return result.getRowsJS()[0]!;
        });

        const rowCount = Number(values[0]);
        const columns: Catalog.API.Dataset.GetColumnStats.Response['columns'] = {};

        // After the row count, each column's two measures in schema order.
        let position = 1;

        for (const column of view.schema.columns) {
            columns[column.name] = {
                nullCount:     rowCount - Number(values[position]),
                distinctCount: Number(values[position + 1]),
            };

            position += 2;
        }

        return {
            sequence: view.sequence,
            rowCount,
            columns,
        };
    }



    // A transaction with no file changes. Reading the first rows proves the new types parse before it commits.
    public async setSchema(principal: Principal, datasetRid: Dataset.Rid, schema: ColumnSchema): Promise<Dataset.Sequence> {

        const view = await this.transactions.resolveView(principal, datasetRid, BRANCH);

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

        const transaction = await this.transactions.open(principal, datasetRid, 'update', { type: 'user-schema-edit' });

        try {
            return await this.transactions.commit(principal, datasetRid, transaction.rid, schema);
        }
        catch (error) {
            await this.abandon('catalog.storage.setSchema', datasetRid, transaction.rid);

            throw error;
        }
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

        const stored = await this.storage.upload(key, stream, CONTENT_TYPES[format]);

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
                const inferred = await this.describeParquet(key);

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

        await this.transactions.registerChanges(principal, datasetRid, transactionRid, [added]);
        await this.transactions.commit(principal, datasetRid, transactionRid, schema);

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

        const current = await this.transactions.resolveView(principal, datasetRid, BRANCH);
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
            await this.transactions.registerChanges(principal, datasetRid, transactionRid, [added]);
            await this.transactions.commit(principal, datasetRid, transactionRid, null);

            return null;
        }

        if (!sameShape(current.schema, schema)) {
            const message = `${logicalPath} doesn't match the dataset's columns or format — upload it as a snapshot to replace the schema`;

            throw new BadRequestException(message);
        }

        await this.transactions.registerChanges(principal, datasetRid, transactionRid, [added]);
        await this.transactions.commit(principal, datasetRid, transactionRid, null);       // null: the schema stays

        return current.schema;
    }



    // A failed abort is left to the stale-transaction sweep: the caller's own error is the one to report.
    private async abandon(caller: string, datasetRid: Dataset.Rid, transactionRid: Transaction.Rid): Promise<void> {

        const self = Principal.SELF(caller);

        try {
            await this.transactions.abort(self, datasetRid, transactionRid);
        }
        catch {}
    }



    // A CSV's dialect and columns, as DuckDB sniffs them.
    private sniffCsv(key: Storage.File.Key): Promise<ColumnSchema> {

        const location = this.storage.url(key);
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



    // A Parquet file's columns and row count, from its footer.
    private describeParquet(key: Storage.File.Key): Promise<Inferred> {

        const location = this.storage.url(key);
        const url      = literal(location);

        return this.duckdb.with(async (connection): Promise<Inferred> => {

            const describing = await connection.runAndReadAll(`DESCRIBE SELECT * FROM read_parquet(${url})`);
            const counting   = await connection.runAndReadAll(`SELECT count(*) AS n FROM read_parquet(${url})`);

            const columns: ColumnSchema.Column[] = [];

            for (const row of describing.getRowObjectsJS()) {
                columns.push({
                    name:     String(row.column_name),
                    type:     toColumnType(String(row.column_type)),
                    nullable: String(row.null) !== 'NO',
                });
            }

            const count = counting.getRowObjectsJS()[0]!;

            return {
                schema: {
                    columns,
                    reader: { format: 'parquet' },
                },
                rowCount: Number(count.n),
            };
        });
    }



    private readRows(query: string) {
        return this.duckdb.with(async (connection) => {
            const result = await connection.runAndReadAll(query);

            return result.getRowsJson();
        });
    }



    private getFileUrls(view: Dataset.View): string[] {
        return view.files.map((file) => this.storage.url(file.key));
    }
}



// The file's name, if its extension is one we read; else a 400, with the upload drained.
export function requireFormat(file: IncomingFile): string {

    const filename = path.basename(file.filename ?? '').replace(/[^\w.\- ()]/g, '_');

    if (!filename || !Storage.File.formatOf(filename)) {
        file.stream.resume();       // or the client keeps sending into a closed request

        throw new BadRequestException('Upload a .csv, .parquet or .json (.jsonl, .ndjson) file');
    }

    return filename;
}


function assertSameFormat(view: Dataset.View, schema: ColumnSchema): void {

    if (view.files.some((file) => file.format !== schema.reader.format)) {
        const message = `The dataset's files are ${view.files[0]!.format}; the schema's reader must be too`;

        throw new BadRequestException(message);
    }
}


function getColumnList(schema: ColumnSchema): string {
    return schema.columns.map((column) => identifier(column.name)).join(', ');
}


function getReason(error: unknown): string {

    if (error instanceof Error)
        return error.message;

    return String(error);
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
