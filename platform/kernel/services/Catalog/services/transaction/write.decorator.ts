import type { Catalog, Library } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import type { TransactionRepository } from './transaction.repository';


// Check ownership and liveness before writing bytes outside the database.
export function Write() {

    return function <M extends (principal: never, targetRid: never, transactionRid: never, ...rest: never[]) => Promise<unknown>>(
        _target:    object,
        _key:       string | symbol,
        descriptor: TypedPropertyDescriptor<M>,
    ): void {

        const original = descriptor.value as unknown as (this: unknown, ...args: unknown[]) => Promise<unknown>;

        descriptor.value = async function (
            this:           { repository: TransactionRepository },
            principal:      Principal,
            targetRid:      Library.Resource.Rid,
            transactionRid: Catalog.Transaction.Rid,
            ...rest:        unknown[]
        ) {

            await this.repository.assertOpen(principal, targetRid, transactionRid);

            return original.call(this, principal, targetRid, transactionRid, ...rest);
        } as unknown as M;
    };
}
