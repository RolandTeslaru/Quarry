import type { Catalog, Dataset } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import type { CatalogService } from '@quarry/platform-kernel/services/Catalog/catalog.service';
import type { DatasetService } from '../../dataset.service';

// One write, run once the transaction is open.
type Step = (transactionRid: Catalog.Transaction.Rid) => Promise<void>;


// Defer the writes until commit so they share a transaction and produce one dataset view.
export class TransactionWriter {

    private readonly steps: Step[] = [];

    public constructor(
        private readonly datasets:     DatasetService,
        private readonly catalog:      CatalogService,
        private readonly principal:    Principal,
        private readonly datasetRid:   Dataset.Rid,
        private readonly type:         Catalog.Transaction.Type,
        private readonly provenance:   Catalog.Transaction.Provenance,
    ) {}



    public writeFromJson(filename: string, values: unknown[]): this {

        const { principal, datasetRid, catalog } = this;

        this.steps.push(transactionRid =>
            catalog.transactions.write.fromJson(principal, datasetRid, transactionRid, filename, values),
        );

        return this;
    }



    public writeFromJsonToParquet(filename: string, values: unknown[]): this {

        const { principal, datasetRid, catalog } = this;

        this.steps.push(transactionRid =>
            catalog.transactions.write.fromJsonToParquet(principal, datasetRid, transactionRid, filename, values),
        );

        return this;
    }



    public async commit(): Promise<Catalog.Transaction> {

        const { datasets, principal, datasetRid } = this;
        const { transactions } = this.catalog;

        const transaction = await transactions.open(principal, datasetRid, this.type, this.provenance);

        try {
            for (const step of this.steps)
                await step(transaction.rid);

            const [committed] = await datasets.commitMany(principal, { [datasetRid]: transaction.rid });

            return committed;
        }
        catch (error) {
            // A failed abort is left to the stale-transaction sweep: the write's own error is the one to report.
            try {
                await transactions.abort(principal, datasetRid, transaction.rid);
            }
            catch {}

            throw error;
        }
    }
}
