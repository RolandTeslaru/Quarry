import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import * as path from 'node:path';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Catalog, Dataset, Foundations, type Platform } from '@quarry/shared/domain';
import { identifier, literal, scan, toColumnType } from '@quarry/integrations/core/duckdb';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { RequireUserPrincipal } from '@quarry/platform-kernel/auth/require-user-principal';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { Audit } from '@quarry/platform-kernel/services/Audit/audit.decorator';
import { AuditService } from '@quarry/platform-kernel/services/Audit/audit.service';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { Purges } from '@quarry/platform-kernel/services/Library/services/trash/purges.decorator';
import { DatasetRepository } from './dataset.repository';
import { DuckDb } from '../../storage/duckdb';
import { assertSameFormat, getColumnList, getReason } from '../../storage/files';
import { TransactionService } from '../transaction/transaction.service';

import TabularSchema = Catalog.TabularSchema;
import DatasetAPI    = Catalog.API.Dataset;
import SignedUrl     = Catalog.SignedUrl;

// Datasets have no other branches yet.
const BRANCH = Foundations.MAIN_BRANCH;

const SERVICE = Principal.SELF('catalog.dataset');

// A sample written for one response: where it is, and which version it came from.
export interface DatasetSample {
    readonly file:     string;
    readonly sequence: Dataset.Sequence;
}


// Datasets: creating and finding them, and reading their files. Every write, an upload included, is
// TransactionService's. The reads are gated, since they hand out contents:
//
//   view, preview, previewWithSchema, previewFile   the files, or rows read from them, for the UI
//   sample                                           a Parquet sample the caller streams
//   getColumnStats                                   nulls and distinct counts per column
//   getSignedReadUrls                                one version's files, for a job's runtime
@Injectable()
export class DatasetService {

    constructor(
        private readonly gatekeeper:   GatekeeperService,
        public readonly audit:         AuditService,
        private readonly repository:   DatasetRepository,
        private readonly transactions: TransactionService,
        private readonly lake:         Lake,
        private readonly duckdb:       DuckDb,
        private readonly library:      LibraryService,
    ) {}



    // ── Datasets ─────────────────────────────────────────────────────────────────────────────────────────────────

    // Creating is writing into the parent folder: RLS's call on the insert.
    public async create(principal: Principal, request: DatasetAPI.Create.Request): Promise<Dataset> {

        const { name, description, parentRid } = request;

        return this.repository.create(principal, {
            rid: Dataset.createRid(),
            name,
            description,
            parentRid,
        });
    }



    public async list(principal: Principal): Promise<Dataset[]> {
        return this.repository.list(principal);
    }



    public async get(principal: Principal, rid: Dataset.Rid): Promise<Dataset> {
        const dataset = await this.repository.get(principal, rid);

        if (!dataset)
            throw new NotFoundException('Not found');

        return dataset;
    }



    // Each has data, a committed version, or it's a conflict naming the first that hasn't. 404 for one the principal
    // can't see.
    public async assertNotEmpty(principal: Principal, rids: Iterable<Dataset.Rid>): Promise<void> {
        for (const rid of rids) {
            const dataset = await this.get(principal, rid);

            if (dataset.lastSequence === 0)
                throw new ConflictException(`${rid} has no data yet`);
        }
    }



    public async getByReference(principal: Principal, reference: string): Promise<Dataset> {
        const rid = Dataset.Rid.safeParse(reference);

        if (rid.success)
            return this.get(principal, rid.data);

        const resource = await this.library.getByPath(principal, reference);

        return this.get(principal, Dataset.Rid.parse(resource.rid));
    }



    // By RID or library path, or, for a path nothing is at yet, a new empty one there.
    public async getOrCreateByReference(principal: Principal, reference: string): Promise<Dataset> {
        const rid = Dataset.Rid.safeParse(reference);

        if (rid.success)
            return this.get(principal, rid.data);

        const existing = await this.library.findByPath(principal, reference);

        if (existing)
            return this.get(principal, Dataset.Rid.parse(existing.rid));

        const destination = await this.library.ensureDestination(principal, reference);

        return this.create(principal, { ...destination, description: null });
    }



    // Each dataset's newest committed transaction on main: its current version, and what wrote it. Null if none.
    public async getLatestTransactions(
        principal:   Principal,
        datasetRids: Dataset.Rid[],
    ): Promise<Record<Dataset.Rid, Catalog.Transaction | null>> {
        return this.transactions.getLatestMany(principal, datasetRids);
    }



    // Each dataset's current schema on main: null before the first commit, for raw files, or for one the caller
    // can't read.
    public async getSchemas(
        principal:   Principal,
        datasetRids: Dataset.Rid[],
    ): Promise<Record<Dataset.Rid, TabularSchema | null>> {
        return this.transactions.getSchemas(principal, datasetRids);
    }



    // Gated, not left to RLS: a discoverer can read the branch but not the transactions, so RLS alone would answer
    // with a silently empty view, and the view hands out storage keys.
    @Audit('read', (sequence?: Dataset.Sequence) => ({ op: 'view', sequence: sequence ?? null }))
    @SecurityGate('read')
    public async view(principal: Principal, rid: Dataset.Rid, sequence?: Dataset.Sequence): Promise<Dataset.View> {
        return this.transactions.resolveView(principal, rid, BRANCH, sequence);
    }



    @SecurityGate('read')
    public async getLatestTransaction(principal: Principal, rid: Dataset.Rid): Promise<Catalog.Transaction | null> {
        const latest = await this.transactions.getLatestMany(principal, [rid]);

        return latest[rid];
    }



    // An app opening the dataset's page: the dataset, read with the audit `open` recorded (one transaction), then its
    // latest view. Gated like view: it hands out storage keys.
    @RequireUserPrincipal('Only users open pages')
    @SecurityGate('read')
    public async open(
        principal:   Principal.User,
        rid:         Dataset.Rid,
        application: Platform.Application.Id,
    ): Promise<DatasetAPI.Open.Response> {

        const dataset = await this.repository.open(principal, rid, application);

        if (!dataset)
            throw new NotFoundException('Not found');

        const view = await this.transactions.resolveView(principal, rid, BRANCH);

        return { dataset, view };
    }



    // ── Reading files ────────────────────────────────────────────────────────────────────────────────────────────

    // A random sample of the latest view, as a Parquet file in the temp directory: the caller streams and deletes it.
    @Audit('read', (rows: number) => ({ op: 'sample', rows }))
    @SecurityGate('read')
    public async sample(principal: Principal, datasetRid: Dataset.Rid, rows: number): Promise<DatasetSample> {

        const view = await this.transactions.resolveView(principal, datasetRid, BRANCH);

        if (view.files.length === 0)
            throw new ConflictException('The dataset has no committed data yet');

        if (!view.schema)
            throw new ConflictException(
                'The dataset holds raw files, with no schema to sample by: a transform reads them with files()',
            );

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
    ): Promise<SignedUrl.Read> {

        const view = await this.transactions.resolveView(principal, datasetRid, BRANCH, sequence);

        const files: SignedUrl.Read.File[] = [];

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
    ): Promise<DatasetAPI.Preview.Response> {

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



    // Read with a draft schema, nothing committed. Files that don't read this way are a 400 naming why, as in
    // setSchema.
    @Audit('read', (_schema: TabularSchema, limit: number) => ({ op: 'preview', limit }))
    @SecurityGate('read')
    public async previewWithSchema(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        schema:     TabularSchema,
        limit:      number,
    ): Promise<DatasetAPI.PreviewWithSchema.Response> {

        const view = await this.transactions.resolveView(principal, datasetRid, BRANCH);

        if (view.files.length === 0) {
            return {
                schema,
                rows: [],
            };
        }

        assertSameFormat(view, schema);

        const urls    = this.getFileUrls(view);
        const table   = scan(schema, urls);
        const columns = getColumnList(schema);

        try {
            const rows = await this.readRows(`SELECT ${columns} FROM ${table} LIMIT ${limit}`);

            return {
                schema,
                rows,
            };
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
    ): Promise<DatasetAPI.PreviewFile.Response> {

        const view  = await this.transactions.resolveView(principal, datasetRid, BRANCH);
        const files = Object.fromEntries(view.files.map(file => [file.logicalPath, file]));
        const file  = files[path];

        if (!file)
            throw new NotFoundException(`This dataset has no file ${path}`);

        const url = literal(this.lake.url(file.key));

        if (file.format === 'json') {
            const max   = DatasetAPI.PreviewFile.MAX_TEXT_CHARS;
            const query = `SELECT substr(content, 1, ${max}), length(content) > ${max} FROM read_text(${url})`;
            const [row] = await this.readRows(query);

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
    ): Promise<DatasetAPI.GetColumnStats.Response> {

        const view = await this.transactions.resolveView(principal, datasetRid, BRANCH);

        if (!view.schema || view.files.length === 0) {
            return {
                sequence: view.sequence,
                rowCount: 0,
                columns:  {},
            };
        }

        const measures = view.schema.columns.flatMap(column => [
            `count(${identifier(column.name)})`,
            `approx_count_distinct(${identifier(column.name)})`,
        ]);

        const urls  = this.getFileUrls(view);
        const table = scan(view.schema, urls);
        const query = `SELECT count(*), ${measures.join(', ')} FROM ${table}`;

        const values = await this.duckdb.with(async (connection) => {
            const result = await connection.runAndReadAll(query);

            return result.getRowsJS()[0]!;
        });

        const rowCount = Number(values[0]);

        // After the row count, each column's two measures in schema order.
        const columns = Object.fromEntries(view.schema.columns.map((column, index) => [
            column.name,
            {
                nullCount:     rowCount - Number(values[1 + index * 2]),
                distinctCount: Number(values[2 + index * 2]),
            },
        ]));

        return {
            sequence: view.sequence,
            rowCount,
            columns,
        };
    }



    // ── Helpers ──────────────────────────────────────────────────────────────────────────────────────────────────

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

            const columns: TabularSchema.Column[] = result.columnNames().map((name, index) => ({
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



    // Its files first, by its storage root: the rows aren't needed to find them, and a crash leaves the rows for the
    // rerun. The row's delete takes its branches, transactions and file changes with it.
    @Purges('dataset')
    private async purge(rid: Dataset.Rid): Promise<void> {

        await this.lake.deletePrefix(Dataset.getStorageRoot(rid));
        await this.repository.delete(SERVICE, rid);
    }
}
