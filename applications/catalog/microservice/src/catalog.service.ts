import * as path from 'node:path';
import { Injectable } from '@nestjs/common';
import { Catalog, Dataset, Foundations } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { DurableEventHandle, InjectDurableEvent } from '@quarry/platform-kernel/infra/durable';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { Sweep } from '@quarry/platform-kernel/infra/sweep';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { CatalogRepository } from './repository/catalog.repository';
import { DatasetService } from './services/dataset/dataset.service';
import { DatasetsOutputMiddleware } from './services/transaction/datasets-output.middleware';
import { TransactionWriter } from './services/transaction/transaction-writer';
import { TransactionService } from './services/transaction/transaction.service';
import { ViewService } from './services/view/view.service';
import { type IncomingFile, requireFormat } from './storage/files';

import TabularSchema = Catalog.TabularSchema;
import Transaction   = Catalog.Transaction;

// The transaction sweep: an open transaction this old is abandoned; an aborted one's files are deleted this long after.
const STALE_OPEN_HOURS   = 24;
const SWEEP_ABORTED_DAYS = 7;


// Catalog's one way in, for its controllers and for other applications. Datasets, transactions and views are each one
// service's, so they're public: callers use `datasets`, `transactions` and `views` directly. What it adds is what
// spans them:
//
//   commitMany                       transactions committed with the views they bring
//   upload, createFromFile           a person's file into a dataset, or into a new one
//   begin                            a transaction written as one chain, then committed
//   createDatasetsOutputMiddleware   a job's dataset outputs, written by the process it runs
//   sweepTransactions                abandoned transactions aborted, aborted ones' files deleted
//
// Every write ends in commitMany, whoever writes: a person's upload, a job's outputs, Holocron's begin() chain. Files
// go into an open transaction first (TransactionService: open, store, registerFile), so nothing is read before the
// commit. The commit is where views change: transactions only know files, and ViewService decides, from the files a
// commit adds, whether it brings a new view (a first one, added columns) or is refused. Reads take a version's files
// from its transactions and its schema from the view acting at it.
@Injectable()
export class CatalogService {

    constructor(
        public readonly datasets:     DatasetService,
        public readonly transactions: TransactionService,
        public readonly views:        ViewService,

        private readonly lake:        Lake,
        private readonly library:     LibraryService,
        private readonly repository:  CatalogRepository,

        @InjectDurableEvent(Catalog.DurableEvent.DatasetUpdated)
        private readonly durableDatasetUpdatedEvent: DurableEventHandle<typeof Catalog.DurableEvent.DatasetUpdated>,
    ) {}



    // Commits these open transactions with the views they bring:
    //
    //   1. Each transaction's added files, and the view they bring by ViewService's rules. A refusal (400) throws here,
    //      so nothing commits.
    //   2. The transactions committed and their new views added at the versions they committed as, in one transaction
    //      (CatalogRepository).
    //   3. DatasetUpdated relayed: Forge's schedules and Ontology's indexes hear of the new versions.
    public async commitMany(
        principal:          Principal,
        transactions:       Record<Dataset.Rid, Transaction.Rid>,
        incrementalCursors: Record<Dataset.Rid, string | null> = {},
    ): Promise<Transaction[]> {

        const committing = await this.transactions.getCommittingMany(principal, transactions);
        const newViews   = await this.views.computeNewViews(principal, committing);

        // Every one asked for, so one that isn't open any more throws rather than being left out.
        const commits = Foundations.getKeys(transactions).map((datasetRid) => ({
            rid:    transactions[datasetRid],
            datasetRid,
            cursor: incrementalCursors[datasetRid],
        }));

        const committed = await this.repository.commitMany(principal, commits, newViews);

        await this.durableDatasetUpdatedEvent.relay();

        return committed;
    }



    // A person's file, stored as it came and committed with the view it brings; aborted if that's refused. The
    // dataset's schema after it: none, for raw files.
    public async upload(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        mode:       'snapshot' | 'append',
        file:       IncomingFile,
    ): Promise<TabularSchema | null> {

        const transaction = await this.transactions.openUpload(principal, datasetRid, mode, file);

        try {
            await this.commitMany(principal, { [datasetRid]: transaction.rid });
        }
        catch (error) {
            // A failed abort is left to the stale-transaction sweep: the refusal is the one to report.
            try {
                await this.transactions.abort(principal, datasetRid, transaction.rid);
            }
            catch {}

            throw error;
        }

        const schemas = await this.views.getSchemas(principal, [datasetRid]);

        return schemas[datasetRid];
    }



    // Named after the file unless a name is given. Trashed again if the file can't be stored or read.
    public async createFromFile(
        principal: Principal,
        fields:    Catalog.API.Dataset.Upload.NewFields,
        file:      IncomingFile,
    ): Promise<Catalog.API.Dataset.Upload.Response> {

        const filename = requireFormat(file);
        // "sales 2026.csv" → "sales 2026"
        const stem = path.parse(filename).name.trim() || filename;

        const dataset = await this.datasets.create(principal, {
            name:        fields.name ?? stem.slice(0, 255),
            description: fields.description,
            parentRid:   fields.parentRid,
        });

        try {
            const schema = await this.upload(principal, dataset.rid, 'snapshot', file);

            return {
                dataset: await this.datasets.get(principal, dataset.rid),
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
        return new TransactionWriter(this, principal, datasetRid, type, provenance);
    }



    // Their transactions, as the job's principal (DatasetsOutputMiddleware).
    public createDatasetsOutputMiddleware(
        principal: Principal.User,
        outputs:   Record<string, Dataset.Rid>,
        openings:  Record<Dataset.Rid, Catalog.Transaction.Opening>,
    ): DatasetsOutputMiddleware {
        return new DatasetsOutputMiddleware(this, principal, outputs, openings);
    }



    // Transactions left open longer than STALE_OPEN_HOURS aborted, then the storage prefix of every one aborted in the
    // last SWEEP_ABORTED_DAYS deleted (idempotent: an already-swept prefix lists empty).
    @Sweep(Catalog.Sweep.Transactions.Definition)
    public async sweepTransactions(): Promise<Catalog.Sweep.Transactions.Result> {

        const self = Principal.SELF('catalog.sweep.transactions');

        const aborted = await this.transactions.abortStale(self, STALE_OPEN_HOURS);
        const sweep   = await this.transactions.getRecentlyAborted(self, SWEEP_ABORTED_DAYS);

        let filesDeleted = 0;

        for (const transaction of sweep)
            filesDeleted += await this.lake.deletePrefix(Dataset.getStoragePrefix(transaction.dataset_rid, transaction.rid));

        return { aborted: aborted.length, filesDeleted };
    }
}
