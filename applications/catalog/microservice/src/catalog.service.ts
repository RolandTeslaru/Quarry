import * as path from 'node:path';
import { Injectable } from '@nestjs/common';
import { Catalog, Dataset } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { Sweep } from '@quarry/platform-kernel/infra/sweep';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { DatasetService } from './services/dataset/dataset.service';
import { DatasetsOutputMiddleware } from './services/transaction/datasets-output.middleware';
import { TransactionService } from './services/transaction/transaction.service';
import { type IncomingFile, requireFormat } from './storage/files';

// The transaction sweep: an open transaction this old is abandoned; an aborted one's files are deleted this long after.
const STALE_OPEN_HOURS   = 24;
const SWEEP_ABORTED_DAYS = 7;


// Catalog's one way in, for its controllers and for other applications. Datasets and transactions are each one
// service's, so they're public: callers use `datasets` and `transactions` directly. What it adds is what spans them:
//
//   createFromFile                   a new dataset, and the file uploaded into it
//   createDatasetsOutputMiddleware   a job's dataset outputs, written by the process it runs
//   sweepTransactions                abandoned transactions aborted, aborted ones' files deleted
@Injectable()
export class CatalogService {

    constructor(
        public readonly datasets:     DatasetService,
        public readonly transactions: TransactionService,
        private readonly lake:        Lake,
        private readonly library:     LibraryService,
    ) {}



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
            const schema = await this.transactions.upload(principal, dataset.rid, 'snapshot', file);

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



    // Their transactions, as the job's principal (DatasetsOutputMiddleware).
    public createDatasetsOutputMiddleware(
        principal: Principal.User,
        outputs:   Record<string, Dataset.Rid>,
        openings:  Record<Dataset.Rid, Catalog.Transaction.Opening>,
    ): DatasetsOutputMiddleware {
        return new DatasetsOutputMiddleware(this.transactions, principal, outputs, openings);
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
