import type { Catalog, Dataset } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';

type Address = (principal: Principal, datasetRid: Dataset.Rid, transactionRid: Catalog.Transaction.Rid) => Promise<void>;


// Guards a TransactionService method shaped (principal, datasetRid, transactionRid, ...rest) that writes into a
// transaction: before it runs, a 404 unless the transaction is the dataset's, and a 409 unless it's still open.
export function Write() {

    return function <M extends (principal: never, datasetRid: never, transactionRid: never, ...rest: never[]) => Promise<unknown>>(
        _target:    object,                                 // the class has assertOpen(principal, datasetRid, transactionRid)
        _key:       string | symbol,
        descriptor: TypedPropertyDescriptor<M>,
    ): void {

        const original = descriptor.value as unknown as (this: unknown, ...args: unknown[]) => Promise<unknown>;

        descriptor.value = async function (
            this:           { assertOpen: Address },
            principal:      Principal,
            datasetRid:     Dataset.Rid,
            transactionRid: Catalog.Transaction.Rid,
            ...rest:        unknown[]
        ) {

            await this.assertOpen(principal, datasetRid, transactionRid);

            return original.call(this, principal, datasetRid, transactionRid, ...rest);
        } as unknown as M;
    };
}
