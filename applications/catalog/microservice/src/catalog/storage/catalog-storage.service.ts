import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import * as path from 'node:path';
import type { Readable } from 'node:stream';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Catalog, Dataset, Foundations, Storage } from '@quarry/shared/domain';
import { fromColumnType, identifier, literal, toColumnType } from '@quarry/integrations/core/duckdb';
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

/** A sample written for one response: where it is, and which version it came from. */
export interface DatasetSample {
    readonly file:     string;
    readonly sequence: Dataset.Sequence;
}

/** A file as it arrives in a multipart request — read once, as a stream. */
export interface IncomingFile {
    readonly filename: string;
    readonly stream:   Readable;
}

/** What a stored file says about itself. */
interface Inferred {
    readonly schema:   ColumnSchema;
    readonly rowCount: number | null;
}

/**
 * Files in, rows out — Foundry's model: an uploaded CSV or Parquet file is
 * stored exactly as it came, in one transaction, and the dataset's schema says
 * how to read it (for CSV, its columns and dialect, inferred by DuckDB and
 * editable). Reached as `catalog.storage`.
 *
 *   upload       file → transaction (snapshot or append) → inferred schema → commit
 *   preview      the latest view's first rows, read with its schema
 *   setSchema    a transaction that changes only the schema
 *
 * Writes are RLS's (write on the dataset); reads are gated — they hand out file contents.
 */
@Injectable()
export class CatalogStorage {

    constructor(
        readonly gatekeeper:                    GatekeeperService,
        readonly audit:                         AuditService,
        private readonly transactions:          TransactionService,
        private readonly datasetRepository:     DatasetRepository,
        private readonly storage:               FileStorage,
        private readonly duckdb:                DuckDb,
    ) {}

    /**
     * Snapshot: the file replaces the dataset's files and schema. Append: the file
     * is added, and must have the dataset's format and columns — it's read with
     * the dataset's schema, not its own.
     */
    async upload(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        mode:       'snapshot' | 'append',
        file:       IncomingFile,
    ): Promise<Catalog.API.Dataset.Upload.Response> {
        const filename = requireFormat(file);
        const format = Storage.File.formatOf(filename)!;
        let transaction: Catalog.Transaction;

        // Opening first: may this principal write here at all (RLS), before anything about its contents is answered.
        try {
            transaction = await this.transactions.open(principal, datasetRid, mode, { upload: filename });
        }
        catch (error) {
            file.stream.resume();                           // drain the upload, or the request never ends
            throw error;
        }

        try {
            const key = Dataset.getStorageKey(datasetRid, transaction.rid, filename);
            let contentType = 'application/vnd.apache.parquet';

            if (format === 'csv')
                contentType = 'text/csv';

            if (format === 'json')
                contentType = 'application/json';

            const stored = await this.storage.upload(key, file.stream, contentType);

            if (stored.bytes === 0)
                throw new BadRequestException(`${filename} is empty`);

            let added: Extract<Catalog.Transaction.FileChange, { op: 'add' }>;
            let inferred: ColumnSchema | null = null;

            // A raw file (JSON) has no schema: a transform reads it. Parquet and CSV describe or are sniffed for theirs.
            if (format === 'json') {
                added = {
                    op:          'add',
                    logicalPath: filename,
                    format:      'json',
                    key,
                    bytes:       stored.bytes,
                    rowCount:    null,
                };
            }
            else if (format === 'csv') {
                inferred = (await this.infer(format, key)).schema;
                added = {
                    op:          'add',
                    logicalPath: filename,
                    format:      'csv',
                    key,
                    bytes:       stored.bytes,
                    rowCount:    null,
                };
            }
            else {
                const described = await this.infer(format, key);

                inferred = described.schema;
                added = {
                    op:          'add',
                    logicalPath: filename,
                    format:      'parquet',
                    key,
                    bytes:       stored.bytes,
                    rowCount:    described.rowCount,
                };
            }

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
            file.stream.resume();                           // drain what's left, or the request never ends

            // A failed abort is left to the stale-transaction sweep: the upload's own error is the one to report.
            try {
                await this.transactions.abort(Principal.SELF('catalog.storage.upload'), datasetRid, transaction.rid);
            }
            catch {}

            throw error;
        }
    }

    /** The file replaces the dataset's files, and its own schema becomes the dataset's — none, for a raw file. */
    private async snapshot(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Catalog.Transaction.Rid,
        added:          Catalog.Transaction.FileChange,
        schema:         ColumnSchema | null,
    ): Promise<ColumnSchema | null> {
        await this.transactions.registerChanges(principal, datasetRid, transactionRid, [added]);
        await this.transactions.commit(principal, datasetRid, transactionRid, schema);

        return schema;
    }

    /**
     * The file joins the dataset's files under a new name. It must have their format; a tabular one is read with the
     * dataset's schema, so it must have the same dialect and columns too. The dataset's first file sets the schema, as a snapshot would.
     */
    private async append(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Catalog.Transaction.Rid,
        added:          Extract<Catalog.Transaction.FileChange, { op: 'add' }>,
        schema:         ColumnSchema | null,
    ): Promise<ColumnSchema | null> {
        const current = await this.transactions.resolveView(principal, datasetRid, Foundations.MAIN_BRANCH);

        if (current.files.some((existing) => existing.logicalPath === added.logicalPath)) {
            const message = `The dataset already has a file named ${added.logicalPath} — upload as a snapshot to replace its files`;

            throw new ConflictException(message);
        }

        if (current.files.length === 0)
            return this.snapshot(principal, datasetRid, transactionRid, added, schema);

        if (current.files.some((existing) => existing.format !== added.format)) {
            const message = `${added.logicalPath} is ${added.format}, the dataset's files are ${current.files[0]!.format} — upload it as a snapshot to replace them`;

            throw new BadRequestException(message);
        }

        // Raw files: the same format is all there is to match.
        if (!current.schema || !schema) {
            await this.transactions.registerChanges(principal, datasetRid, transactionRid, [added]);
            await this.transactions.commit(principal, datasetRid, transactionRid, null);

            return null;
        }

        if (!sameShape(current.schema, schema)) {
            const message = `${added.logicalPath} doesn't match the dataset's columns or format — upload it as a snapshot to replace the schema`;

            throw new BadRequestException(message);
        }

        await this.transactions.registerChanges(principal, datasetRid, transactionRid, [added]);
        await this.transactions.commit(principal, datasetRid, transactionRid, null);       // null: the schema stays

        return current.schema;
    }

    /**
     * A random sample of the latest view, written to a Parquet file in the temp
     * directory (the caller streams and deletes it).
     */
    @Audit('read', (rows: number) => ({ op: 'sample', rows }))
    @SecurityGate('read')
    async sample(principal: Principal, datasetRid: Dataset.Rid, rows: number): Promise<DatasetSample> {
        const view = await this.transactions.resolveView(principal, datasetRid, Foundations.MAIN_BRANCH);

        if (view.files.length === 0)
            throw new ConflictException('The dataset has no committed data yet');

        if (!view.schema)
            throw new ConflictException('The dataset holds raw files, with no schema to sample by: a transform reads them with files()');

        const urls = view.files.map((file) => this.storage.url(file.key));
        const scan = this.scan(view.schema, urls);
        const columns = view.schema.columns.map((column) => identifier(column.name)).join(', ');
        const file = path.join(os.tmpdir(), `quarry-sample-${randomUUID()}.parquet`);
        const sampled = `SELECT ${columns} FROM ${scan} USING SAMPLE reservoir(${rows} ROWS)`;
        const query = `COPY (${sampled}) TO ${literal(file)} (FORMAT parquet)`;

        await this.duckdb.with((connection) => connection.run(query));

        return {
            file,
            sequence: view.sequence,
        };
    }

    /** One version's files as signed read URLs, for a job's runtime. */
    @Audit('read', (sequence: Dataset.Sequence) => ({ op: 'read-passes', sequence }))
    @SecurityGate('read')
    async getSignedReadUrls(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        sequence:   Dataset.Sequence,
    ): Promise<Catalog.SignedUrl.Read> {
        const view = await this.transactions.resolveView(principal, datasetRid, Foundations.MAIN_BRANCH, sequence);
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

    /** Where a job writes one file of an output: a URL that PUTs it into the output's open transaction, and only an open one. */
    @SecurityGate('write')
    async getSignedWriteUrl(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Catalog.Transaction.Rid,
        filename:       string,
    ): Promise<string> {
        await this.transactions.assertOpen(principal, datasetRid, transactionRid);

        return this.storage.presignPut(Dataset.getStorageKey(datasetRid, transactionRid, filename));
    }

    /**
     * A file a job uploaded, registered on its output's open transaction: its footer gives its columns and rows
     * (and proves it's Parquet). Every file of the output must have the same columns.
     */
    async registerFile(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Catalog.Transaction.Rid,
        filename:       string,
        bytes:          number,
    ): Promise<void> {
        const key = Dataset.getStorageKey(datasetRid, transactionRid, filename);
        const inferred = await this.infer('parquet', key);

        const file: Catalog.Transaction.FileChange = {
            op:          'add',
            logicalPath: `${transactionRid}/${filename}`,     // unique per transaction: runs name their files alike, and a later append mustn't replace an earlier one
            format:      'parquet',
            key,
            bytes,
            rowCount:    inferred.rowCount,
        };

        await this.transactions.registerFile(principal, datasetRid, transactionRid, file, inferred.schema);
    }

    /** The first `limit` rows of the latest view. RLS alone would answer a discoverer with an empty view. */
    @Audit('read', (limit: number) => ({ op: 'preview', limit }))
    @SecurityGate('read')
    async preview(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        limit:      number,
    ): Promise<Catalog.API.Dataset.Preview.Response> {
        const view = await this.transactions.resolveView(principal, datasetRid, Foundations.MAIN_BRANCH);

        if (!view.schema || view.files.length === 0) {
            return {
                schema: view.schema,
                rows:   [],
            };
        }

        const urls = view.files.map((file) => this.storage.url(file.key));
        const scan = this.scan(view.schema, urls);
        const columns = view.schema.columns.map((column) => identifier(column.name)).join(', ');
        const query = `SELECT ${columns} FROM ${scan} LIMIT ${limit}`;

        const rows = await this.duckdb.with(async (connection) => {
            const result = await connection.runAndReadAll(query);

            return result.getRowsJson();
        });

        return {
            schema: view.schema,
            rows,
        };
    }

    /**
     * The latest view's first rows read with a draft schema — nothing committed. The reader's format must
     * stay the files'; files that don't read this way are a 400 naming why, as setSchema's check is.
     */
    @Audit('read', (_schema: ColumnSchema, limit: number) => ({ op: 'preview', limit }))
    @SecurityGate('read')
    async previewWithSchema(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        schema:     ColumnSchema,
        limit:      number,
    ): Promise<Catalog.API.Dataset.PreviewWithSchema.Response> {
        const view = await this.transactions.resolveView(principal, datasetRid, Foundations.MAIN_BRANCH);

        if (view.files.length === 0)
            return { schema, rows: [] };

        if (view.files.some((file) => file.format !== schema.reader.format)) {
            const message = `The dataset's files are ${view.files[0]!.format}; the schema's reader must be too`;

            throw new BadRequestException(message);
        }

        const urls = view.files.map((file) => this.storage.url(file.key));
        const columns = schema.columns.map((column) => identifier(column.name)).join(', ');
        const query = `SELECT ${columns} FROM ${this.scan(schema, urls)} LIMIT ${limit}`;

        try {
            const rows = await this.duckdb.with(async (connection) => {
                const result = await connection.runAndReadAll(query);

                return result.getRowsJson();
            });

            return { schema, rows };
        }
        catch (error) {
            const reason = error instanceof Error ? error.message : String(error);

            throw new BadRequestException(`The files don't read with this schema: ${reason}`);
        }
    }

    /**
     * Each column's nulls and (approximate) distinct values over the whole latest view, read with its
     * schema — one pass over every file. Nothing committed yet: no rows, no columns.
     */
    @Audit('read', () => ({ op: 'column-stats' }))
    @SecurityGate('read')
    async getColumnStats(principal: Principal, datasetRid: Dataset.Rid): Promise<Catalog.API.Dataset.GetColumnStats.Response> {
        const view = await this.transactions.resolveView(principal, datasetRid, Foundations.MAIN_BRANCH);

        if (!view.schema || view.files.length === 0)
            return { sequence: view.sequence, rowCount: 0, columns: {} };

        const urls = view.files.map((file) => this.storage.url(file.key));
        const measures = ['count(*)'];

        for (const column of view.schema.columns) {
            measures.push(`count(${identifier(column.name)})`);
            measures.push(`approx_count_distinct(${identifier(column.name)})`);
        }

        const query = `SELECT ${measures.join(', ')} FROM ${this.scan(view.schema, urls)}`;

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

        return { sequence: view.sequence, rowCount, columns };
    }

    /**
     * Replaces the schema: a transaction with no file changes. The reader's
     * format must stay the files' format; whether the new types parse is checked
     * by reading the first rows before committing.
     */
    async setSchema(principal: Principal, datasetRid: Dataset.Rid, schema: ColumnSchema): Promise<Dataset.Sequence> {
        const view = await this.transactions.resolveView(principal, datasetRid, Foundations.MAIN_BRANCH);

        if (view.files.length === 0)
            throw new BadRequestException('The dataset has no files to describe yet');

        if (view.files.some((file) => file.format !== schema.reader.format)) {
            const message = `The dataset's files are ${view.files[0]!.format}; the schema's reader must be too`;

            throw new BadRequestException(message);
        }

        const urls = view.files.map((file) => this.storage.url(file.key));
        const query = `SELECT * FROM ${this.scan(schema, urls)} LIMIT 100`;

        try {
            await this.duckdb.with((connection) => connection.run(query));
        }
        catch (error) {
            const reason = error instanceof Error ? error.message : String(error);

            throw new BadRequestException(`The files don't read with this schema: ${reason}`);
        }

        const transaction = await this.transactions.open(principal, datasetRid, 'update', { schemaEdit: true });

        try {
            return await this.transactions.commit(principal, datasetRid, transaction.rid, schema);
        }
        catch (error) {
            // A failed abort is left to the stale-transaction sweep: the commit's own error is the one to report.
            try {
                await this.transactions.abort(Principal.SELF('catalog.storage.setSchema'), datasetRid, transaction.rid);
            }
            catch {}

            throw error;
        }
    }

    // ── DuckDB ──────────────────────────────────────────────────────────

    /** What a stored file says about itself: a CSV's dialect and columns (sniffed), a Parquet file's columns and rows. */
    private infer(format: Storage.File.Format, key: Storage.File.Key): Promise<Inferred> {
        const url = literal(this.storage.url(key));

        return this.duckdb.with(async (connection): Promise<Inferred> => {
            if (format === 'csv') {
                const query = `SELECT Delimiter, Quote, Escape, HasHeader, Columns FROM sniff_csv(${url})`;
                const sniffing = await connection.runAndReadAll(query);
                const sniffed = sniffing.getRowObjectsJS()[0]!;
                const columns: ColumnSchema.Column[] = [];

                for (const column of sniffed.Columns as { name: string; type: string }[]) {
                    columns.push({
                        name:     column.name,
                        type:     toColumnType(column.type),
                        nullable: true,
                    });
                }

                return {
                    schema: {
                        columns,
                        reader: {
                            format:    'csv',
                            delimiter: String(sniffed.Delimiter),
                            quote:     character(sniffed.Quote),
                            escape:    character(sniffed.Escape),
                            header:    Boolean(sniffed.HasHeader),
                        },
                    },
                    rowCount: null,
                };
            }

            const describing = await connection.runAndReadAll(`DESCRIBE SELECT * FROM read_parquet(${url})`);
            const counting = await connection.runAndReadAll(`SELECT count(*) AS n FROM read_parquet(${url})`);
            const columns: ColumnSchema.Column[] = [];

            for (const row of describing.getRowObjectsJS()) {
                columns.push({
                    name:     String(row.column_name),
                    type:     toColumnType(String(row.column_type)),
                    nullable: String(row.null) !== 'NO',
                });
            }

            return {
                schema: {
                    columns,
                    reader: { format: 'parquet' },
                },
                rowCount: Number(counting.getRowObjectsJS()[0]!.n),
            };
        });
    }

    /** A DuckDB table expression reading these files with this schema — CSV columns cast to the schema's types. */
    private scan(schema: ColumnSchema, urls: string[]): string {
        const files = `[${urls.map(literal).join(', ')}]`;

        if (schema.reader.format === 'parquet')
            return `read_parquet(${files}, union_by_name = true)`;

        const { delimiter, quote, escape, header } = schema.reader;
        const columns: string[] = [];

        for (const column of schema.columns)
            columns.push(`${literal(column.name)}: ${literal(fromColumnType(column.type))}`);

        const options = [
            `delim = ${literal(delimiter)}`,
            `quote = ${literal(quote)}`,
            `escape = ${literal(escape)}`,
            `header = ${header}`,
            'auto_detect = false',
            `columns = {${columns.join(', ')}}`,
        ];

        return `read_csv(${files}, ${options.join(', ')})`;
    }
}

// ── helpers ─────────────────────────────────────────────────────────────

/** The file's name, if its extension is one we read (CSV, Parquet) — else 400, the upload drained. */
export function requireFormat(file: IncomingFile): string {
    const filename = path.basename(file.filename ?? '').replace(/[^\w.\- ()]/g, '_');

    if (!filename || !Storage.File.formatOf(filename)) {
        file.stream.resume();                               // or the client keeps sending into a closed request

        throw new BadRequestException('Upload a .csv, .parquet or .json (.jsonl, .ndjson) file');
    }

    return filename;
}

/** DuckDB reports "no quote/escape character" as "(empty)". */
function character(value: unknown): string {
    if (value === '(empty)' || value === null || value === undefined)
        return '';

    return String(value);
}

/** Same format, same column names in the same order. Types may differ: appended files are read with the dataset's schema. */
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
