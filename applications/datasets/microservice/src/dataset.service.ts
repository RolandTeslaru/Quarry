import * as path from 'node:path';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Catalog, Dataset, Foundations, Library, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { RequireUserPrincipal } from '@quarry/platform-kernel/auth/require-user-principal';
import { DurableEventHandle, InjectDurableEvent } from '@quarry/platform-kernel/infra/durable';
import { CatalogService } from '@quarry/platform-kernel/services/Catalog/catalog.service';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { Audit } from '@quarry/platform-kernel/services/Audit/audit.decorator';
import { AuditService } from '@quarry/platform-kernel/services/Audit/audit.service';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { Purges } from '@quarry/platform-kernel/services/Library/services/trash/purges.decorator';
import { DatasetRepository } from './dataset.repository';
import { type DatasetSample, VersionReader } from './storage/version-reader';
import type { IncomingFile } from '@quarry/platform-kernel/http/multipart';
import { requireFormat } from './storage/files';
import { TransactionWriter } from './services/transaction/transaction-writer';
import { DatasetsOutputMiddleware } from './services/transaction/datasets-output.middleware';
import type { NewView } from './services/view/view.repository';
import { ViewService } from './services/view/view.service';

import Transaction   = Catalog.Transaction;
import TabularSchema = Dataset.TabularSchema;
import DatasetAPI    = Dataset.API;
import SignedUrl     = Dataset.SignedUrl;
import Resource      = Library.Resource;

// Datasets have no other branches yet.
const BRANCH = Foundations.MAIN_BRANCH;

const SERVICE = Principal.SELF('datasets.purge');

@Injectable()
export class DatasetService {

    public constructor(
        private readonly gatekeeper:    GatekeeperService,
        public readonly audit:          AuditService, // @Audit's
        private readonly repository:    DatasetRepository,
        public readonly views:          ViewService,
        private readonly lake:          Lake,
        private readonly reader:        VersionReader,
        private readonly library:       LibraryService,
        private readonly catalog:       CatalogService,

        @InjectDurableEvent(Dataset.DurableEvent.DatasetUpdated)
        private readonly datasetUpdated: DurableEventHandle<typeof Dataset.DurableEvent.DatasetUpdated>,
    ) {}



    // ── Datasets ─────────────────────────────────────────────────────────────────────────────────────────────────

    @Transactional()
    public async create(principal: Principal, request: DatasetAPI.Create.Request): Promise<Dataset> {

        const { name, description, parentRid } = request;

        const dataset = await this.repository.create(principal, {
            rid: Dataset.createRid(),
            name,
            description,
            parentRid,
        });

        await this.catalog.createHead(principal, dataset.rid);

        return dataset;
    }



    @Transactional()
    public async list(principal: Principal, request: DatasetAPI.List.Request): Promise<DatasetAPI.List.Response> {
        return this.repository.list(principal, request);
    }



    @Transactional()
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



    @Transactional()
    public async getByReference(
        principal: Principal,
        reference: Resource.Reference<Dataset.Rid>,
    ): Promise<Dataset> {

        const rid = await this.library.resolveReference(principal, reference, Dataset.Rid);

        return this.get(principal, rid);
    }



    @Transactional()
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
    @Transactional()
    public async getLatestTransactions(
        principal:   Principal,
        datasetRids: Dataset.Rid[],
    ): Promise<Record<Dataset.Rid, Transaction | null>> {
        return this.catalog.transactions.getLatestMany(principal, datasetRids);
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
    public async getVersion(principal: Principal, rid: Dataset.Rid, sequence?: Dataset.Sequence): Promise<Dataset.Version> {
        return this.resolveVersion(principal, rid, sequence);
    }



    @SecurityGate('read')
    @Transactional()
    public async getLatestTransaction(principal: Principal, rid: Dataset.Rid): Promise<Transaction | null> {
        const latest = await this.catalog.transactions.getLatestMany(principal, [rid]);

        return latest[rid];
    }



    // Gated like version: a discoverer can read the branch but not its transactions.
    @SecurityGate('read')
    @Transactional()
    public async getHistory(
        principal: Principal,
        rid:       Dataset.Rid,
        offset:    number,
        limit:     number,
    ): Promise<DatasetAPI.GetHistory.Response> {

        const rows         = await this.catalog.transactions.getHistory(principal, rid, BRANCH, offset, limit);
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
    @Transactional()
    public async open(
        principal:   Principal.User,
        rid:         Dataset.Rid,
        application: Platform.Application.Id,
        sequence?:   Dataset.Sequence,
    ): Promise<DatasetAPI.Open.Response> {

        // A concurrent commit must never make the pinned sequence newer than the head we return.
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

    @Audit('read', (rows: number) => ({ op: 'sample', rows }))
    @SecurityGate('read')
    public async sample(principal: Principal, datasetRid: Dataset.Rid, rows: number): Promise<DatasetSample> {

        const version = await this.resolveVersion(principal, datasetRid);

        return this.reader.sample(version, rows);
    }



    @Audit('read', (sequence: Dataset.Sequence) => ({ op: 'read-passes', sequence }))
    @SecurityGate('read')
    public async getSignedReadUrls(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        sequence:   Dataset.Sequence,
    ): Promise<SignedUrl.Read> {

        const version = await this.resolveVersion(principal, datasetRid, sequence);

        return this.reader.getSignedReadUrls(version);
    }



    // The returned sequence must identify the files actually read, even if the head advanced during the scan.
    @Audit('read', ({ limit, sequence, offset, columns }: DatasetAPI.Preview.Query) => ({
        op: 'preview',
        limit,
        sequence: sequence ?? null,
        offset,
        columns,
    }))
    @SecurityGate('read')
    public async preview(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        query:      DatasetAPI.Preview.Query,
    ): Promise<DatasetAPI.Preview.Response & Pick<Dataset.Version, 'sequence'>> {

        const version = await this.resolveVersion(principal, datasetRid, query.sequence);
        const preview = await this.reader.preview(version, query);

        return {
            ...preview,
            sequence: version.sequence,
        };
    }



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

        return this.reader.previewFile(version, path, limit);
    }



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

        return this.reader.getColumnStats(version);
    }



    @Transactional()
    private async resolveVersion(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        sequence?:  Dataset.Sequence,
    ): Promise<Dataset.Version> {

        const files  = await this.catalog.transactions.getVersionFiles(principal, datasetRid, BRANCH, sequence);
        const schema = await this.views.getSchema(principal, datasetRid, BRANCH, files.sequence);

        return { ...files, schema };
    }



    // ── Writing ──────────────────────────────────────────────────────────────────────────────────────────────────────

    // Schema inference reads object storage, so it runs before the database transaction.
    public async commitMany(
        principal:    Principal,
        transactions: Record<Dataset.Rid, Transaction.Rid>,
        cursors:      Record<Dataset.Rid, string | null> = {},
    ): Promise<Transaction.Committed[]> {

        const pending = await this.catalog.transactions.getCommittingMany(principal, transactions);
        const views   = await this.views.computeNewViews(principal, pending);

        const incremental: Record<Dataset.Rid, Transaction.Incremental> = {};

        for (const { transaction } of pending) {
            const datasetRid = transaction.targetRid;
            const cursor     = cursors[datasetRid];

            if (cursor === undefined)
                continue;

            if (transaction.type === 'append')
                incremental[datasetRid] = { cursor };

            if (transaction.type === 'snapshot' && transaction.incremental) {
                incremental[datasetRid] = {
                    ...transaction.incremental,
                    cursor,
                };
            }
        }

        return this.commitWithViews(principal, transactions, incremental, views);
    }



    @Transactional()
    private async commitWithViews(
        principal:    Principal,
        transactions: Record<Dataset.Rid, Transaction.Rid>,
        incremental:  Record<Dataset.Rid, Transaction.Incremental>,
        views:        NewView[],
    ): Promise<Transaction.Committed[]> {

        const committed = await this.catalog.transactions.commitMany(principal, transactions, incremental);

        await this.views.insertDetected(principal, committed, views);

        await this.datasetUpdated.publish(committed.map(transaction => ({
            payload: { transaction },
            eventId: transaction.rid,
        })));

        return committed;
    }



    public async upload(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        mode:       'snapshot' | 'append',
        file:       IncomingFile,
    ): Promise<Pick<Dataset.Version, 'sequence' | 'schema'>> {

        const { filename, format } = requireFormat(file);

        let transaction: Transaction;
        let committed:   Transaction.Committed;

        try {
            transaction = await this.catalog.transactions.open(principal, datasetRid, mode, {
                type: 'user-upload',
                filename,
            });
        }
        catch (error) {
            file.stream.resume();
            throw error;
        }

        try {
            const stored = await this.catalog.transactions.write.fromStream(
                principal, datasetRid, transaction.rid, filename, format, file.stream,
            );

            if (stored.bytes === 0)
                throw new BadRequestException(`${filename} is empty`);

            if (mode === 'append') {
                const { files } = await this.catalog.transactions.getVersionFiles(principal, datasetRid, BRANCH);

                if (files.some(existing => existing.format !== format)) {
                    const message = `${filename} is ${format}, the dataset's files are ${files[0]!.format} — `
                                  + 'upload it as a snapshot to replace them';

                    throw new BadRequestException(message);
                }
            }

            [committed] = await this.commitMany(principal, { [datasetRid]: transaction.rid });
        }
        catch (error) {
            file.stream.resume();

            // A failed abort is left to the stale-transaction sweep: the refusal is the one to report.
            try {
                await this.catalog.transactions.abort(principal, datasetRid, transaction.rid);
            }
            catch {}

            throw error;
        }

        const { branch, sequence } = committed;
        const schema = await this.views.getSchema(principal, datasetRid, branch, sequence);

        return {
            sequence,
            schema,
        };
    }



    // Named after the file unless a name is given. Trashed again if the file can't be stored or read.
    public async createFromFile(
        principal: Principal,
        fields:    Dataset.API.Upload.NewFields,
        file:      IncomingFile,
    ): Promise<Dataset.API.Upload.Response> {

        const { filename } = requireFormat(file);
        const stem         = path.parse(filename).name.trim() || filename;

        const dataset = await this.create(principal, {
            name:        fields.name ?? stem.slice(0, 255),
            description: fields.description,
            parentRid:   fields.parentRid,
        });

        try {
            const { schema } = await this.upload(principal, dataset.rid, 'snapshot', file);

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



    // A transaction written as one chain, run by its commit():
    // `begin(principal, rid, 'append', provenance).writeFromJsonToParquet(…).commit()`.
    public begin(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        type:       Transaction.Type,
        provenance: Transaction.Provenance,
    ): TransactionWriter {
        return new TransactionWriter(this, this.catalog, principal, datasetRid, type, provenance);
    }



    // Their transactions, as the job's principal (DatasetsOutputMiddleware).
    public createDatasetsOutputMiddleware(
        principal: Principal.User,
        outputs:   Record<string, Dataset.Rid>,
        openings:  Transaction.Opening<Dataset.Rid>[],
    ): DatasetsOutputMiddleware {
        return new DatasetsOutputMiddleware(this, this.catalog, principal, outputs, openings);
    }



    // Delete the bytes first so a failed purge can still find the resource on retry.
    @Purges('dataset')
    private async purge(rid: Dataset.Rid): Promise<void> {

        await this.lake.deletePrefix(Catalog.getStorageRoot(rid));
        await this.deleteMetadata(rid);
    }



    @Transactional()
    private async deleteMetadata(rid: Dataset.Rid): Promise<void> {
        await this.catalog.deleteHeads(SERVICE, rid);
        await this.repository.delete(SERVICE, rid);
    }
}
