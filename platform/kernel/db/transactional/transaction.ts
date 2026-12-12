import { AsyncLocalStorage } from 'node:async_hooks';
import { InternalServerErrorException } from '@nestjs/common';
import type { Transaction } from 'kysely';
import { System } from '@quarry/shared/server/system';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import type { Database } from '../pool';

type CommitCallback = () => Promise<unknown>;

interface TransactionContext {

    readonly trx:         Transaction<unknown>;
    readonly principal:   Principal;
    readonly database:    Database;
    readonly afterCommit: Map<string, CommitCallback>;
}

const log = System.log.withContext('Database');

const transactionStorage = new AsyncLocalStorage<TransactionContext>();



export function getTransactionContext(): TransactionContext {

    const context = transactionStorage.getStore();

    if (!context)
        throw new InternalServerErrorException('No open transaction — is the method missing @Transactional?');

    return context;
}



// Joined calls share one callback per key, even when several repositories publish to the same queue.
export function afterCommit(key: string, callback: CommitCallback): void {
    getTransactionContext().afterCommit.set(key, callback);
}



export async function runInTransaction<R>(
    database:  Database,
    principal: Principal,
    operation: string,
    checkLive: (trx: Transaction<unknown>) => Promise<void>,
    call:      () => Promise<R>,
): Promise<R> {

    const open = transactionStorage.getStore();

    // Holocron's tabular index uses a separate PostgreSQL server.
    if (open?.database === database) {
        if (!samePrincipal(open.principal, principal))
            throw new InternalServerErrorException(`${operation} can't join a transaction opened as another principal`);

        await checkLive(open.trx);

        return call();
    }

    const callbacks = new Map<string, CommitCallback>();

    const run = async (trx: Transaction<unknown>): Promise<R> => {
        await checkLive(trx);

        return transactionStorage.run({
            trx,
            principal,
            database,
            afterCommit: callbacks,
        }, call);
    };

    const result = principal.type === 'service'
        ? await database.asService(`${operation} (${principal.reason})`, run)
        : await database.asUser(principal, run);

    // An independent commit can still have a caller's transaction on the stack.
    for (const [key, callback] of callbacks) {
        try {
            await transactionStorage.exit(callback);
        }
        catch (error) {
            log.error('After-commit callback failed', {
                key,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    }

    return result;
}



function samePrincipal(open: Principal, next: Principal): boolean {
    switch (open.type) {
        case 'user':     return next.type === 'user' && next.userRid === open.userRid;
        case 'delegate': return next.type === 'delegate' && next.userRid === open.userRid && next.via === open.via;
        case 'service':  return next.type === 'service';
    }
}
