import { BadRequestException, Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Catalog, Dataset, Foundations, Storage } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { CatalogService } from '@quarry/platform-kernel/services/Catalog/catalog.service';
import { DuckDb } from '@quarry/platform-kernel/infra/duckdb';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { Audit } from '@quarry/platform-kernel/services/Audit/audit.decorator';
import { AuditService } from '@quarry/platform-kernel/services/Audit/audit.service';
import { scan } from '@quarry/integrations/core/duckdb';
import { getColumnList, getReason } from '../../storage/files';
import { FileInferenceService } from '../file-inference/file-inference.service';
import { type NewView, ViewRepository } from './view.repository';

import DatasetAPI    = Dataset.API;
import TabularSchema = Dataset.TabularSchema;
import Transaction   = Catalog.Transaction;
import View          = Dataset.View;

// Datasets have no other branches yet.
const BRANCH = Foundations.MAIN_BRANCH;

// A schema is checked against this many rows of the files before it's applied.
const SCHEMA_CHECK_ROWS = 100;


// A dataset's views, and everything about its schema: reading the acting one at a version, applying, editing or
// removing one, detecting one from files, and the new view a commit brings. Transactions know only files.
//
//   getSchemas, getSchema          the acting schema at the head, or at one version
//   listBetween                    every view on a range of versions, for the history
//   preview, set, remove           a draft schema tried on the latest version, then a person's view at it: no
//                                  transaction, the files don't change
//   detectSchema                   a schema for the latest version's files, for Apply schema to start from
//   computeNewViews                the view each commit brings, by the rules below
@Injectable()
export class ViewService {

    public constructor(
        private readonly gatekeeper:    GatekeeperService,
        public readonly audit:          AuditService, // @Audit's
        private readonly repository:    ViewRepository,
        private readonly catalog:       CatalogService,
        private readonly lake:          Lake,
        private readonly duckdb:        DuckDb,
        private readonly fileInference: FileInferenceService,
    ) {}



    // ── Reading ──────────────────────────────────────────────────────────────────────────────────────────────────

    // Each dataset's schema at its head: null with none, for raw files, or for a trashed dataset.
    @Transactional()
    public async getSchemas(
        principal:   Principal,
        datasetRids: Dataset.Rid[],
        branch = BRANCH,
    ): Promise<Record<Dataset.Rid, TabularSchema | null>> {

        const views = await this.repository.getActingViewMany(principal, datasetRids, branch);

        return Object.fromEntries(Object.entries(views).map(([datasetRid, view]) => [
            datasetRid,
            view?.schema ?? null,
        ]));
    }



    @Transactional()
    public async getSchema(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        branch:     Foundations.Branch,
        sequence:   Dataset.Sequence,
    ): Promise<TabularSchema | null> {

        const view = await this.repository.getActingView(principal, datasetRid, branch, sequence);

        return view?.schema ?? null;
    }



    // Every view holding from a version in `from`…`to`, newest first, replaced ones too: a history's.
    @Transactional()
    public async listBetween(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        from:       Dataset.Sequence,
        to:         Dataset.Sequence,
    ): Promise<View[]> {
        return this.repository.listBetween(principal, datasetRid, BRANCH, from, to);
    }



    // ── Applying, editing, removing ──────────────────────────────────────────────────────────────────────────────

    // The latest version read with a draft schema, nothing saved: what Apply or Edit schema would make of it.
    @Audit('read', (_schema: TabularSchema, limit: number) => ({ op: 'preview', limit }))
    @SecurityGate('read')
    public async preview(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        schema:     TabularSchema,
        limit:      number,
    ): Promise<DatasetAPI.PreviewWithSchema.Response> {

        const { files } = await this.catalog.transactions.getVersionFiles(principal, datasetRid, BRANCH);

        if (files.length === 0)
            return { schema, rows: [] };

        const rows = await this.readWithSchema(files, schema, limit);

        return { schema, rows };
    }



    // A person's schema, from the latest version on. The files are read with it first: a schema they don't read
    // with is refused.
    @SecurityGate('write')
    public async set(principal: Principal, datasetRid: Dataset.Rid, schema: TabularSchema): Promise<Dataset.Sequence> {

        const { files } = await this.catalog.transactions.getVersionFiles(principal, datasetRid, BRANCH);

        if (files.length === 0)
            throw new BadRequestException('The dataset has no files to describe yet');

        await this.readWithSchema(files, schema, SCHEMA_CHECK_ROWS);

        return this.insertAtHead(principal, datasetRid, schema);
    }



    // From the latest version on, the files read as raw files again. The versions before it keep their schema.
    @SecurityGate('write')
    public async remove(principal: Principal, datasetRid: Dataset.Rid): Promise<Dataset.Sequence> {
        return this.insertAtHead(principal, datasetRid, null);
    }



    // ── Detecting ────────────────────────────────────────────────────────────────────────────────────────────────

    // A schema for the latest version's files, inferred from the first of them. Nothing is saved.
    @SecurityGate('read')
    public async detectSchema(principal: Principal, datasetRid: Dataset.Rid): Promise<TabularSchema> {

        const { files } = await this.catalog.transactions.getVersionFiles(principal, datasetRid, BRANCH);
        const [first]   = files;

        if (!first)
            throw new BadRequestException('The dataset has no files to describe yet');

        return this.fileInference.inferSchema(first);
    }



    // ── At a commit ──────────────────────────────────────────────────────────────────────────────────────────────

    // The view each of these transactions brings, before they commit. A refusal (400) throws, so nothing commits.
    public async computeNewViews(principal: Principal, committing: Transaction.Pending<Dataset.Rid>[]): Promise<NewView[]> {

        const datasetRids = committing.map(({ transaction }) => transaction.targetRid);
        const actingViews = await this.repository.getActingViewMany(principal, datasetRids, BRANCH);

        const newViews: NewView[] = [];

        for (const pending of committing) {
            const acting = actingViews[pending.transaction.targetRid];
            const view   = await this.computeNewView(pending, acting);

            if (view)
                newViews.push(view);
        }

        return newViews;
    }



    @Transactional()
    public async insertDetected(
        principal: Principal,
        committed: Transaction[],
        newViews:  NewView[],
    ): Promise<void> {

        const sequences: Record<Transaction.Rid, Transaction.Sequence> = {};

        for (const transaction of committed)
            if (transaction.status === 'committed')
                sequences[transaction.rid] = transaction.sequence;

        const views = newViews.map(({ transaction, schema }): View => ({
            rid:            View.createRid(),
            datasetRid:     transaction.targetRid,
            branch:         transaction.branch,
            transactionRid: transaction.rid,
            sequence:       sequences[transaction.rid],
            schema,
            origin:         'detected',
            setBy:          Principal.actorOf(principal),
            setAt:          new Date(),
        }));

        await this.repository.insertMany(principal, views);
    }



    // ── Helpers ──────────────────────────────────────────────────────────────────────────────────────────────────

    // Files' first rows read with a schema: the files in the schema's format, their values parsing as its types.
    // A 400 naming why, if not.
    private async readWithSchema(
        files:   Storage.File[],
        schema:  TabularSchema,
        limit:   number,
    ): Promise<DatasetAPI.PreviewWithSchema.Response['rows']> {

        this.assertSameFormat(files, schema);

        const urls  = files.map((file) => this.lake.url(file.key));
        const query = `SELECT ${getColumnList(schema)} FROM ${scan(schema, urls)} LIMIT ${limit}`;

        try {
            return await this.duckdb.readRows(query);
        }
        catch (error) {
            throw new BadRequestException(`The files don't read with this schema: ${getReason(error)}`);
        }
    }



    // Files are read one way: a schema's reader must be their format.
    private assertSameFormat(files: Storage.File[], schema: TabularSchema): void {

        const other = files.find(file => file.format !== schema.reader.format);

        if (other) {
            const message = `The file is ${other.format}, the schema reads ${schema.reader.format}`;

            throw new BadRequestException(message);
        }
    }



    // A view applied by a person at the dataset's latest version.
    @Transactional()
    private async insertAtHead(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        schema:     TabularSchema | null,
    ): Promise<Dataset.Sequence> {

        const latest = await this.catalog.transactions.getLatestMany(principal, [datasetRid]);
        const head   = latest[datasetRid];

        if (head?.status !== 'committed')
            throw new BadRequestException('The dataset has no files to describe yet');

        await this.repository.insertMany(principal, [{
            rid:            View.createRid(),
            datasetRid,
            branch:         head.branch,
            transactionRid: head.rid,
            sequence:       head.sequence,
            schema,
            origin:         'applied',
            setBy:          Principal.actorOf(principal),
            setAt:          new Date(),
        }]);

        return head.sequence;
    }



    // The view one transaction brings, by its files' columns compared with the acting view — by name, never by
    // detected type, which may be wrong:
    //
    //   no view yet        Parquet, or a person's CSV upload: a first view, as detected. Other files stay raw
    //   raw (removed)      stays raw
    //   a snapshot         same columns: none. Else a new view, each column it keeps keeping its type
    //   an append, update  same columns: none. Only new ones: a new view adding them. Anything else is refused
    //
    // CSV columns are read by position, so their order counts; a JSON document needn't have every field.
    private async computeNewView(
        committing: Transaction.Pending<Dataset.Rid>,
        actingView: View | null,
    ): Promise<NewView | null> {

        const { transaction, files } = committing;

        // Nothing added (a delete): nothing reads differently.
        if (files.length === 0)
            return null;

        const detected = await this.inferFilesSchema(files);

        if (!actingView) {
            const upload  = transaction.provenance.type === 'user-upload';
            const tabular = detected.reader.format === 'parquet' || (detected.reader.format === 'csv' && upload);

            return tabular ? { transaction, schema: detected } : null;
        }

        const current = actingView.schema;

        if (!current)
            return null;

        if (isSameColumns(current, detected))
            return null;

        if (transaction.type === 'snapshot')
            return { transaction, schema: keepTypes(current, detected) };

        if (detected.reader.format !== current.reader.format) {
            const message = `The files are ${detected.reader.format}, the dataset reads ${current.reader.format}: `
                          + 'write them as a snapshot';

            throw new BadRequestException(message);
        }

        if (!isAdditive(current, detected)) {
            const message = `The files' columns changed (${describeChange(current, detected)}): `
                          + 'edit the schema first, or write them as a snapshot';

            throw new BadRequestException(message);
        }

        const known   = new Set(current.columns.map((column) => column.name));
        const columns = detected.columns.filter((column) => !known.has(column.name));

        return { transaction, schema: { ...current, columns: [...current.columns, ...columns] } };
    }



    // The files' schema: every Parquet part's columns must agree; CSV and JSON are read from the first file.
    private async inferFilesSchema(files: Storage.File[]): Promise<TabularSchema> {

        const [first] = files;
        const schema  = await this.fileInference.inferSchema(first!);

        this.assertSameFormat(files, schema);

        if (first!.format !== 'parquet')
            return schema;

        for (const part of files.slice(1)) {
            const other = await this.fileInference.inferSchema(part);

            if (!isSameColumns(schema, other))
                throw new BadRequestException('The Parquet files written don\'t all have the same columns');
        }

        return schema;
    }

}




function getNames(schema: TabularSchema): string[] {
    return schema.columns.map((column) => column.name);
}



// The same columns, by name: in the same order for CSV; a JSON file's documents may leave some out.
function isSameColumns(current: TabularSchema, detected: TabularSchema): boolean {

    const names = getNames(current);
    const found = getNames(detected);

    if (detected.reader.format !== current.reader.format)
        return false;

    if (current.reader.format === 'csv')
        return names.length === found.length && names.every((name, index) => found[index] === name);

    if (current.reader.format === 'json')
        return found.every((name) => names.includes(name));

    return names.length === found.length && found.every((name) => names.includes(name));
}



// Only new columns: every current one is still there (in front, in the same order, for CSV).
function isAdditive(current: TabularSchema, detected: TabularSchema): boolean {

    const names = getNames(current);
    const found = getNames(detected);

    if (current.reader.format === 'csv')
        return names.every((name, index) => found[index] === name);

    if (current.reader.format === 'json')
        return true;

    return names.every((name) => found.includes(name));
}



// "status gone", or "reordered", for the refusal.
function describeChange(current: TabularSchema, detected: TabularSchema): string {

    const found = getNames(detected);
    const gone  = getNames(current).filter((name) => !found.includes(name));

    if (gone.length > 0)
        return `${gone.join(', ')} gone`;

    return 'reordered';
}



// A snapshot's new columns, each one the current view already has keeping its type and the current reader kept
// where the format is the same: a person's choices outlive a detection.
function keepTypes(current: TabularSchema, detected: TabularSchema): TabularSchema {

    const kept    = Object.fromEntries(current.columns.map((column) => [column.name, column]));
    const columns = detected.columns.map((column) => kept[column.name] ?? column);
    const reader  = detected.reader.format === current.reader.format ? current.reader : detected.reader;

    return { columns, reader };
}
