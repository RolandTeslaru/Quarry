import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import * as path from 'node:path';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Catalog, Dataset, Foundations, Library, type Platform } from '@quarry/shared/domain';
import { identifier, literal, scan, toColumnType } from '@quarry/integrations/core/duckdb';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { Sweep } from '@quarry/platform-kernel/infra/sweep';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { Audit } from '@quarry/platform-kernel/services/Audit/audit.decorator';
import { AuditService } from '@quarry/platform-kernel/services/Audit/audit.service';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { DatasetRepository } from './dataset.repository';
import { DuckDb } from './storage/duckdb';
import { type IncomingFile, assertSameFormat, getColumnList, getReason, requireFormat } from './storage/files';
import { DatasetsOutputMiddleware } from '../transaction/datasets-output.middleware';
import { TransactionService } from '../transaction/transaction.service';

import ColumnSchema = Catalog.ColumnSchema;

// Datasets have no other branches yet.
const BRANCH = Foundations.MAIN_BRANCH;

// The transaction sweep: an open transaction this old is abandoned; an aborted one's files are deleted this long after.
const STALE_OPEN_HOURS   = 24;
const SWEEP_ABORTED_DAYS = 7;

// A sample written for one response: where it is, and which version it came from.
export interface DatasetSample {
    readonly file:     string;
    readonly sequence: Dataset.Sequence;
}

/**
 * Catalog's one way in, for its controllers and for other applications: datasets, and reading their files (a
 * preview, a sample, column stats, signed read URLs), gated since they hand out contents. Every write, an upload
 * included, is TransactionService's (src/transaction), reached as `transaction`: open, write, commit.
 */
@Injectable()
export class CatalogService {

    constructor(
        private readonly gatekeeper:            GatekeeperService,
        readonly audit:                         AuditService,
        private readonly datasetRepository:     DatasetRepository,
        readonly transaction:                   TransactionService,
        private readonly lake:                  Lake,
        private readonly duckdb:                DuckDb,
        private readonly library:               LibraryService,
    ) {}

    /** Creating = writing into the parent folder — RLS's call on the insert. */
    async createDataset(principal: Principal, request: Catalog.API.Dataset.Create.Request): Promise<Dataset> {
        return this.datasetRepository.create(principal, {
            rid:         Dataset.createRid(),
            name:        request.name,
            description: request.description,
            parentRid:   request.parentRid,
        });
    }

    /** A new dataset from a file, named after it unless a name is given. Trashed again if the file can't be stored or read. */
    async createFromFile(
        principal: Principal,
        fields:    Catalog.API.Dataset.Upload.NewFields,
        file:      IncomingFile,
    ): Promise<Catalog.API.Dataset.Upload.Response> {
        const filename = requireFormat(file);
        // "sales 2026.csv" → "sales 2026"
        const stem = path.parse(filename).name.trim() || filename;

        const dataset = await this.datasetRepository.create(principal, {
            rid:         Dataset.createRid(),
            name:        fields.name ?? stem.slice(0, 255),
            description: fields.description,
            parentRid:   fields.parentRid,
        });

        try {
            const schema = await this.transaction.upload(principal, dataset.rid, 'snapshot', file);

            return {
                dataset: await this.get(principal, dataset.rid),
                schema,
            };
        }
        catch (error) {
            // A failed trash leaves an empty dataset behind: the upload's own error is the one to report.
            try {
                await this.library.trash(principal, dataset.rid);
            }
            catch {}

            throw error;
        }
    }

    /** Datasets the principal can discover (RLS). */
    async list(principal: Principal): Promise<Dataset[]> {
        return this.datasetRepository.list(principal);
    }

    async get(principal: Principal, rid: Dataset.Rid): Promise<Dataset> {
        const dataset = await this.datasetRepository.get(principal, rid);

        if (!dataset)
            throw new NotFoundException('Not found');

        return dataset;
    }

    /** Each of these has data — a committed version — or a conflict, naming the first that hasn't. NotFound for one the principal can't see. */
    async assertNotEmpty(principal: Principal, rids: Iterable<Dataset.Rid>): Promise<void> {
        for (const rid of rids) {
            const dataset = await this.get(principal, rid);

            if (dataset.lastSequence === 0)
                throw new ConflictException(`${rid} has no data yet`);
        }
    }

    /** A dataset by RID or library path. */
    async getByReference(principal: Principal, reference: string): Promise<Dataset> {
        const rid = Dataset.Rid.safeParse(reference);

        if (rid.success)
            return this.get(principal, rid.data);

        const resource = await this.library.getByPath(principal, reference);

        return this.get(principal, Dataset.Rid.parse(resource.rid));
    }

    /** A dataset by RID or library path — or, for a path nothing is at yet, a new empty one there. */
    async getOrCreateByReference(principal: Principal, reference: string): Promise<Dataset> {
        const rid = Dataset.Rid.safeParse(reference);

        if (rid.success)
            return this.get(principal, rid.data);

        const existing = await this.library.findByPath(principal, reference);

        if (existing)
            return this.get(principal, Dataset.Rid.parse(existing.rid));

        const destination = await this.library.ensureDestination(principal, reference);

        return this.createDataset(principal, { ...destination, description: null });
    }

    /** Each dataset's newest committed transaction on main — its current version, and what wrote it. Null if it has none. */
    async getLatestTransactions(principal: Principal, datasetRids: Dataset.Rid[]): Promise<Record<Dataset.Rid, Catalog.Transaction | null>> {
        return this.transaction.getLatestMany(principal, datasetRids);
    }

    /** Each dataset's current schema on main — null before the first commit, for raw files, or for a dataset the caller can't read. */
    async getSchemas(principal: Principal, datasetRids: Dataset.Rid[]): Promise<Record<Dataset.Rid, Catalog.ColumnSchema | null>> {
        return this.transaction.getSchemas(principal, datasetRids);
    }

    /**
     * Gated, not left to RLS: a discoverer can read the branch but not the
     * transactions, so RLS alone would answer with a silently empty view — and
     * the view hands out storage keys.
     */
    @Audit('read', (sequence?: Dataset.Sequence) => ({ op: 'view', sequence: sequence ?? null }))
    @SecurityGate('read')
    async view(principal: Principal, rid: Dataset.Rid, sequence?: Dataset.Sequence): Promise<Dataset.View> {
        return this.transaction.resolveView(principal, rid, Foundations.MAIN_BRANCH, sequence);
    }

    /** The latest version's transaction — when, by whom and how — or null before the first commit. */
    @SecurityGate('read')
    async getLatestTransaction(principal: Principal, rid: Dataset.Rid): Promise<Catalog.Transaction | null> {
        const latest = await this.transaction.getLatestMany(principal, [rid]);

        return latest[rid];
    }

    /**
     * An app opening the dataset's page: the dataset and its latest view, with
     * the audit `open` recorded in the same transaction. Gated like view (it
     * hands out storage keys); only users open pages.
     */
    @SecurityGate('read')
    async open(principal: Principal, rid: Dataset.Rid, application: Platform.Application.Id): Promise<Catalog.API.Dataset.Open.Response> {
        if (principal.type !== 'user')
            throw new ForbiddenException('Only users open pages');

        const opened = await this.datasetRepository.open(principal, rid, application);

        if (!opened)
            throw new NotFoundException('Not found');

        return opened;
    }

    // ── reading a dataset's files ───────────────────────────────────────

    // A random sample of the latest view, as a Parquet file in the temp directory: the caller streams and deletes it.
    @Audit('read', (rows: number) => ({ op: 'sample', rows }))
    @SecurityGate('read')
    public async sample(principal: Principal, datasetRid: Dataset.Rid, rows: number): Promise<DatasetSample> {

        const view = await this.transaction.resolveView(principal, datasetRid, BRANCH);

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



    // A job's dataset outputs, written by the process it runs: their transactions, as the job's principal
    // (DatasetsOutputMiddleware).
    public createDatasetsOutputMiddleware(
        principal: Principal.User,
        outputs:   Record<string, Dataset.Rid>,
        openings:  Record<Dataset.Rid, Catalog.Transaction.Opening>,
    ): DatasetsOutputMiddleware {
        return new DatasetsOutputMiddleware(this.transaction, principal, outputs, openings);
    }



    // One version's files, for a job's runtime.
    @Audit('read', (sequence: Dataset.Sequence) => ({ op: 'read-passes', sequence }))
    @SecurityGate('read')
    public async getSignedReadUrls(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        sequence:   Dataset.Sequence,
    ): Promise<Catalog.SignedUrl.Read> {

        const view = await this.transaction.resolveView(principal, datasetRid, BRANCH, sequence);

        const files: Catalog.SignedUrl.Read.File[] = [];

        for (const file of view.files) {
            files.push({
                url:   await this.lake.presignGet(file.key),
                bytes: file.bytes,
            });
        }

        return {
            sequence: view.sequence,
            schema:   view.schema,
            files,
        };
    }



    // RLS alone would answer a discoverer with an empty view.
    @Audit('read', (limit: number) => ({ op: 'preview', limit }))
    @SecurityGate('read')
    public async preview(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        limit:      number,
    ): Promise<Catalog.API.Dataset.Preview.Response> {

        const view = await this.transaction.resolveView(principal, datasetRid, BRANCH);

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

        const view = await this.transaction.resolveView(principal, datasetRid, BRANCH);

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



    // One file read on its own, as its format says: a raw dataset has no schema to read its files as one table.
    // Parquet and CSV: rows, with the columns DuckDB reads (a CSV sniffed). JSON: its text, the first MAX_TEXT_CHARS.
    @Audit('read', (path: string, limit: number) => ({ op: 'preview-file', path, limit }))
    @SecurityGate('read')
    public async previewFile(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        path:       string,
        limit:      number,
    ): Promise<Catalog.API.Dataset.PreviewFile.Response> {

        const view  = await this.transaction.resolveView(principal, datasetRid, BRANCH);
        const files = Object.fromEntries(view.files.map(file => [file.logicalPath, file]));
        const file  = files[path];

        if (!file)
            throw new NotFoundException(`This dataset has no file ${path}`);

        const url = literal(this.lake.url(file.key));

        if (file.format === 'json') {
            const max   = Catalog.API.Dataset.PreviewFile.MAX_TEXT_CHARS;
            const [row] = await this.readRows(`SELECT substr(content, 1, ${max}), length(content) > ${max} FROM read_text(${url})`);

            return {
                format:    'json',
                text:      String(row![0]),
                truncated: row![1] === true,
            };
        }

        const table = file.format === 'parquet' ? `read_parquet(${url})` : `read_csv(${url})`;

        return {
            format: file.format,
            ...await this.readTable(`SELECT * FROM ${table} LIMIT ${limit}`),
        };
    }



    // Each column's nulls and approximate distinct values, in one pass over every file.
    @Audit('read', () => ({ op: 'column-stats' }))
    @SecurityGate('read')
    public async getColumnStats(
        principal:  Principal,
        datasetRid: Dataset.Rid,
    ): Promise<Catalog.API.Dataset.GetColumnStats.Response> {

        const view = await this.transaction.resolveView(principal, datasetRid, BRANCH);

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



    // ── housekeeping ───

    /**
     * Aborts transactions left open longer than STALE_OPEN_HOURS, then deletes the
     * storage prefix of every transaction aborted in the last SWEEP_ABORTED_DAYS
     * (idempotent — an already-swept prefix lists empty).
     */
    @Sweep(Catalog.Sweep.Transactions.Definition)
    public async sweepTransactions(): Promise<Catalog.Sweep.Transactions.Result> {
        const self = Principal.SELF('catalog.sweep.transactions');
        const aborted = await this.transaction.abortStale(self, STALE_OPEN_HOURS);
        const sweep = await this.transaction.getRecentlyAborted(self, SWEEP_ABORTED_DAYS);

        let filesDeleted = 0;

        for (const transaction of sweep)
            filesDeleted += await this.lake.deletePrefix(Dataset.getStoragePrefix(transaction.dataset_rid, transaction.rid));

        return { aborted: aborted.length, filesDeleted };
    }



    private readRows(query: string) {
        return this.duckdb.with(async (connection) => {
            const result = await connection.runAndReadAll(query);

            return result.getRowsJson();
        });
    }



    // Rows with the columns they came with, typed as datasets type them.
    private readTable(query: string) {
        return this.duckdb.with(async (connection) => {
            const result = await connection.runAndReadAll(query);
            const types  = result.columnTypes();

            const columns: ColumnSchema.Column[] = result.columnNames().map((name, index) => ({
                name,
                type:     toColumnType(types[index]!.toString()),
                nullable: true,
            }));

            return {
                columns,
                rows: result.getRowsJson(),
            };
        });
    }



    private getFileUrls(view: Dataset.View): string[] {
        return view.files.map((file) => this.lake.url(file.key));
    }
}
