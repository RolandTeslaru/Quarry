import type { Catalog, Dataset } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import type { TransactionService } from './transaction.service';

// One write, run once the transaction is open.
type Step = (transactionRid: Catalog.Transaction.Rid) => Promise<void>;


// A transaction written as one chain: begin(…).writeFromJson(…).writeFromJsonToParquet(…).commit(). Nothing happens
// until commit(): it opens the transaction, runs the writes in order, and commits it with the schema its files
// staged, or aborts it if any step fails, so no half-written transaction is left open. TransactionService.begin
// makes one.
export class TransactionWriter {

    private readonly steps: Step[] = [];

    constructor(
        private readonly transactions: TransactionService,
        private readonly principal:    Principal,
        private readonly datasetRid:   Dataset.Rid,
        private readonly type:         Catalog.Transaction.Type,
        private readonly provenance:   Catalog.Transaction.Provenance,
    ) {}



    public writeFromJson(filename: string, values: unknown[]): this {

        this.steps.push(transactionRid => this.transactions.writeFromJson(this.principal, this.datasetRid, transactionRid, filename, values));

        return this;
    }



    public writeFromJsonToParquet(filename: string, values: unknown[]): this {

        this.steps.push(transactionRid => this.transactions.writeFromJsonToParquet(this.principal, this.datasetRid, transactionRid, filename, values));

        return this;
    }



    // The committed transaction: its sequence, type and provenance.
    public async commit(): Promise<Catalog.Transaction> {

        const { transactions, principal, datasetRid } = this;

        const transaction = await transactions.open(principal, datasetRid, this.type, this.provenance);

        try {
            for (const step of this.steps)
                await step(transaction.rid);

            return await transactions.commitStaged(principal, datasetRid, transaction.rid);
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
