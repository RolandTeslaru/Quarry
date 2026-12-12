import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import * as path from 'node:path';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Catalog, Dataset, Foundations, Library, type Platform } from '@quarry/shared/domain';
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
import { getColumnList, getReason } from '../../storage/files';
import { TransactionService } from '../transaction/transaction.service';
import { ViewService } from '../view/view.service';

import TabularSchema = Catalog.TabularSchema;
import DatasetAPI    = Catalog.API.Dataset;
import SignedUrl     = Catalog.SignedUrl;
import Resource      = Library.Resource;

// Datasets have no other branches yet.
const BRANCH = Foundations.MAIN_BRANCH;

const SERVICE = Principal.SELF('catalog.dataset');

// A sample written for one response: where it is, and which version it came from.
export interface DatasetSample {
    readonly file:     string;
    readonly sequence: Dataset.Sequence;
}


// Datasets: creating and finding them, and reading their versions: their files (TransactionService's) read with the
// acting view (ViewService's). Every write, an upload included, is CatalogService's. The reads are gated, since
// they hand out contents:
//
//   version, preview, previewFile   the files, or rows read from them, for the UI
//   sample                                           a Parquet sample the caller streams
//   getColumnStats                                   nulls and distinct counts per column
//   getSignedReadUrls                                one version's files, for a job's runtime
@Injectable()
export class DatasetService {

    public constructor(
        private readonly gatekeeper:   GatekeeperService,
        public readonly audit:         AuditService, // @Audit's
        private readonly repository:   DatasetRepository,
        private readonly transactions: TransactionService,
        private readonly views:        ViewService,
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



    public async getByReference(
        principal: Principal,
        reference: Resource.Reference<Dataset.Rid>,
    ): Promise<Dataset> {

        const rid = await this.library.resolveReference(principal, reference, Dataset.Rid);

        return this.get(principal, rid);
    }



    public async getOrCreateByReference(
        principal: Principal,
        reference: Resource.Reference<Dataset.Rid>,
    ): Promise<Dataset> {

        if (!Resource.Reference.isPath(reference))
            return this.get(principal, reference);

        const existing = await this.library.findByPath(principal, reference);

        if (existing)
            return this.get(principal, Dataset.Rid.parse(existing.rid));

        const destination = await this.library.ensureDestination(principal, reference);

        return this.create(principal, {
            ...destination,
            description: null,
        });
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
        return this.views.getSchemas(principal, datasetRids);
    }



    // Gated, not left to RLS: a discoverer can read the branch but not the transactions, so RLS alone would answer
    // with a silently empty version, and the version hands out storage keys.
    @Audit('read', (sequence?: Dataset.Sequence) => ({ op: 'view', sequence: sequence ?? null }))
    @SecurityGate('read')
    public async getVersion(principal: Principal, rid: Dataset.Rid, sequence?: Dataset.Sequence): Promise<Catalog.Version> {
        return this.resolveVersion(principal, rid, sequence);
    }



    @SecurityGate('read')
    public async getLatestTransaction(principal: Principal, rid: Dataset.Rid): Promise<Catalog.Transaction | null> {
        const latest = await this.transactions.getLatestMany(principal, [rid]);

        return latest[rid];
    }



    // Gated like version: a discoverer can read the branch but not its transactions.
    @SecurityGate('read')
    public async getHistory(
        principal: Principal,
        rid:       Dataset.Rid,
        offset:    number,
        limit:     number,
    ): Promise<DatasetAPI.GetHistory.Response> {

        const rows         = await this.transactions.getHistory(principal, rid, BRANCH, offset, limit);
        const transactions = rows.slice(0, limit);
        const hasMore      = rows.length > limit;

        const sequences = transactions
            .map(({ transaction }) => transaction.sequence)
            .filter((sequence) => sequence !== null);

        const views = sequences.length > 0
            ? await this.views.listBetween(principal, rid, sequences.at(-1)!, sequences[0]!)
            : [];

        return {
            transactions,
            views,
            nextOffset: hasMore ? offset + transactions.length : null,
        };
    }



    // The version includes storage keys, so opening needs read access.
    @RequireUserPrincipal('Only users open pages')
    @SecurityGate('read')
    public async open(
        principal:   Principal.User,
        rid:         Dataset.Rid,
        application: Platform.Application.Id,
        sequence?:   Dataset.Sequence,
    ): Promise<DatasetAPI.Open.Response> {

        // Resolve an explicit sequence before recording the visit. Latest uses the head read with the open.
        const selected = sequence === undefined
            ? undefined
            : await this.resolveVersion(principal, rid, sequence);

        const dataset = await this.repository.open(principal, rid, application);

        if (!dataset)
            throw new NotFoundException('Not found');

        const version = selected ?? await this.resolveVersion(principal, rid, dataset.lastSequence);

        return {
            dataset,
            version,
        };
    }



    // ── Reading files ────────────────────────────────────────────────────────────────────────────────────────────

    // A random sample of the latest version, as a Parquet file in the temp directory: the caller streams and deletes it.
    @Audit('read', (rows: number) => ({ op: 'sample', rows }))
    @SecurityGate('read')
    public async sample(principal: Principal, datasetRid: Dataset.Rid, rows: number): Promise<DatasetSample> {

        const version = await this.resolveVersion(principal, datasetRid);

        if (version.files.length === 0)
            throw new ConflictException('The dataset has no committed data yet');

        if (!version.schema)
            throw new ConflictException(
                'The dataset holds raw files, with no schema to sample by: a transform reads them with files()',
            );

        const urls    = this.getFileUrls(version);
        const table   = scan(version.schema, urls);
        const columns = getColumnList(version.schema);
        const file    = path.join(os.tmpdir(), `quarry-sample-${randomUUID()}.parquet`);

        const sampled = `SELECT ${columns} FROM ${table} USING SAMPLE reservoir(${rows} ROWS)`;
        const query   = `COPY (${sampled}) TO ${literal(file)} (FORMAT parquet)`;

        await this.duckdb.with((connection) => connection.run(query));

        return {
            file,
            sequence: version.sequence,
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

        const version = await this.resolveVersion(principal, datasetRid, sequence);

        const files: SignedUrl.Read.File[] = [];

        for (const file of version.files) {
            files.push({
                url:   await this.lake.presignGet(file.key),
                bytes: file.bytes,
            });
        }

        return {
            sequence: version.sequence,
            schema:   version.schema,
            files,
        };
    }



    // RLS alone would answer a discoverer with an empty version.
    @Audit('read', (limit: number, sequence?: Dataset.Sequence) => ({ op: 'preview', limit, sequence: sequence ?? null }))
    @SecurityGate('read')
    public async preview(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        limit:      number,
        sequence?:  Dataset.Sequence,
    ): Promise<DatasetAPI.Preview.Response> {

        const version = await this.resolveVersion(principal, datasetRid, sequence);

        if (!version.schema || version.files.length === 0) {
            return {
                schema: version.schema,
                rows:   [],
            };
        }

        const urls    = this.getFileUrls(version);
        const table   = scan(version.schema, urls);
        const columns = getColumnList(version.schema);

        const rows = await this.duckdb.readRows(`SELECT ${columns} FROM ${table} LIMIT ${limit}`);

        return {
            schema: version.schema,
            rows,
        };
    }



    // One file read on its own, as its format says: a raw dataset has no schema to read its files as one table.
    // Parquet and CSV: rows, with the columns DuckDB reads (a CSV sniffed). JSON: its text, the first MAX_TEXT_CHARS.
    @Audit('read', (path: string, limit: number, sequence?: Dataset.Sequence) => ({
        op: 'preview-file',
        path,
        limit,
        sequence,
    }))
    @SecurityGate('read')
    public async previewFile(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        path:       string,
        limit:      number,
        sequence?:  Dataset.Sequence,
    ): Promise<DatasetAPI.PreviewFile.Response> {

        const version = await this.resolveVersion(principal, datasetRid, sequence);
        const files   = Object.fromEntries(version.files.map(file => [file.logicalPath, file]));
        const file    = files[path];

        if (!file)
            throw new NotFoundException(`This dataset has no file ${path}`);

        const url = literal(this.lake.url(file.key));

        if (file.format === 'json') {
            const max   = DatasetAPI.PreviewFile.MAX_TEXT_CHARS;
            const query = `SELECT substr(content, 1, ${max}), length(content) > ${max} FROM read_text(${url})`;
            const [row] = await this.duckdb.readRows(query);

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
    @Audit('read', (sequence?: Dataset.Sequence) => ({
        op: 'column-stats',
        sequence,
    }))
    @SecurityGate('read')
    public async getColumnStats(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        sequence?:  Dataset.Sequence,
    ): Promise<DatasetAPI.GetColumnStats.Response> {

        const version = await this.resolveVersion(principal, datasetRid, sequence);

        if (!version.schema || version.files.length === 0) {
            return {
                sequence: version.sequence,
                rowCount: 0,
                columns:  {},
            };
        }

        const measures = version.schema.columns.flatMap(column => [
            `count(${identifier(column.name)})`,
            `approx_count_distinct(${identifier(column.name)})`,
        ]);

        const urls  = this.getFileUrls(version);
        const table = scan(version.schema, urls);
        const query = `SELECT count(*), ${measures.join(', ')} FROM ${table}`;

        const values = await this.duckdb.with(async (connection) => {
            const result = await connection.runAndReadAll(query);

            return result.getRowsJS()[0]!;
        });

        const rowCount = Number(values[0]);

        // After the row count, each column's two measures in schema order.
        const columns = Object.fromEntries(version.schema.columns.map((column, index) => [
            column.name,
            {
                nullCount:     rowCount - Number(values[1 + index * 2]),
                distinctCount: Number(values[2 + index * 2]),
            },
        ]));

        return {
            sequence: version.sequence,
            rowCount,
            columns,
        };
    }



    // ── Helpers ──────────────────────────────────────────────────────────────────────────────────────────────────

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



    // A version: its files, replayed from its transactions, read with the acting view at it. getVersion's, ungated,
    // for the reads here that are gated themselves.
    private async resolveVersion(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        sequence?:  Dataset.Sequence,
    ): Promise<Catalog.Version> {

        const files  = await this.transactions.getVersionFiles(principal, datasetRid, BRANCH, sequence);
        const schema = await this.views.getSchema(principal, datasetRid, BRANCH, files.sequence);

        return { ...files, schema };
    }



    private getFileUrls(version: Pick<Catalog.Version, 'files'>): string[] {
        return version.files.map((file) => this.lake.url(file.key));
    }



    // Its files first, by its storage root: the rows aren't needed to find them, and a crash leaves the rows for the
    // rerun. The row's delete takes its branches, transactions and file changes with it.
    @Purges('dataset')
    private async purge(rid: Dataset.Rid): Promise<void> {

        await this.lake.deletePrefix(Dataset.getStorageRoot(rid));
        await this.repository.delete(SERVICE, rid);
    }
}
