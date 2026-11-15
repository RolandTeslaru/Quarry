import { Injectable } from '@nestjs/common';
import { Catalog, Dataset, Foundations } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { DurableEventHandle, InjectDurableEvent } from '@quarry/platform-kernel/infra/durable';
import { CatalogDB } from '../catalog/catalog.db';
import { TransactionRepository } from './transaction.repository';

/**
 * The dataset write protocol: open → upload under `Dataset.getStoragePrefix` →
 * registerChanges → commit, or abort. Its own module (TransactionModule), beside Catalog;
 * other services inject TransactionService.
 *
 * Writers only ever add files. Nothing here deletes bytes: a `remove` only
 * drops a logical path from the view, and storage GC alone deletes objects.
 *
 * A transaction is always addressed through its dataset (datasetRid, then
 * transactionRid): RLS needs write on that dataset for every step, and
 * @Transactional checks it's live; the repository 404s if the transaction isn't
 * that dataset's.
 */
@Injectable()
export class TransactionService {

    constructor(
        private readonly repository: TransactionRepository,
        @InjectDurableEvent(Catalog.DurableEvent.DatasetUpdated)
        private readonly durableDatasetUpdatedEvent: DurableEventHandle<typeof Catalog.DurableEvent.DatasetUpdated>,
    ) {}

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
     * 404 unless the transaction is this dataset's, 409 unless it's still open: a file is only ever uploaded into an
     * open one, never over a version's.
     */
    async assertOpen(principal: Principal, datasetRid: Dataset.Rid, transactionRid: Catalog.Transaction.Rid): Promise<void> {
        await this.repository.assertOpen(principal, datasetRid, transactionRid);
    }

    /**
     * Adds one file to an open transaction whose files all share one schema — a job's output; the first
     * file's schema is staged on the transaction and committed with it by `commitBatch`.
     */
    async registerFile(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Catalog.Transaction.Rid,
        file:           Catalog.Transaction.FileChange,
        schema:         Catalog.ColumnSchema,
    ): Promise<void> {
        await this.repository.registerFile(principal, datasetRid, transactionRid, file, schema);
    }

    async commit(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        transactionRid: Catalog.Transaction.Rid,
        schema:         Catalog.ColumnSchema | null,
    ): Promise<Dataset.Sequence> {
        const sequence = await this.repository.commit(principal, datasetRid, transactionRid, schema);

        await this.durableDatasetUpdatedEvent.relay();

        return sequence;
    }

    /** Commits these open transactions in one database transaction, each with the schema staged on it and, if incremental, how far it got. */
    public async commitBatch(
        principal:         Principal,
        transactions:      Record<Dataset.Rid, Catalog.Transaction.Rid>,
        incrementalStates: Catalog.Transaction.Incremental.States = {},
    ): Promise<void> {

        const committing = [];

        for (const address of this.getAddresses(transactions))
            committing.push({ ...address, incrementalState: incrementalStates[address.datasetRid] });

        await this.repository.commitBatch(principal, committing);
        await this.durableDatasetUpdatedEvent.relay();
    }

    /** How far each dataset's incremental writer got. */
    async getIncrementalStates(principal: Principal, datasetRids: Dataset.Rid[], branch = Foundations.MAIN_BRANCH): Promise<Catalog.Transaction.Incremental.States> {
        return this.repository.getIncrementalStates(principal, datasetRids, branch);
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
}
