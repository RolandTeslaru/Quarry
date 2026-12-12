import { AsyncLocalStorage } from 'node:async_hooks';
import { InternalServerErrorException } from '@nestjs/common';
import type { Transaction } from 'kysely';
import { System } from '@quarry/shared/server/system';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import type { Database } from '../pool';

type TransactionCallback<P extends Principal> = (principal: P) => unknown;
type RegisteredCallback                      = () => unknown;

interface TransactionContext {

    readonly trx:             Transaction<unknown>;
    readonly principal:       Principal;
    readonly database:        Database;
    readonly afterCommit:     Map<string, RegisteredCallback>;
    readonly afterRollback:   Map<string, RegisteredCallback>;
    readonly afterCompletion: Map<string, RegisteredCallback>;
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
export function afterCommit<P extends Principal>(principal: P, key: string, callback: TransactionCallback<P>): void {
    getTransactionContext().afterCommit.set(key, () => callback(principal));
}



export function afterRollback<P extends Principal>(principal: P, key: string, callback: TransactionCallback<P>): void {
    getTransactionContext().afterRollback.set(key, () => callback(principal));
}



export function afterCompletion<P extends Principal>(principal: P, key: string, callback: TransactionCallback<P>): void {
    getTransactionContext().afterCompletion.set(key, () => callback(principal));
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

    const callbacks = {
        afterCommit:     new Map<string, RegisteredCallback>(),
        afterRollback:   new Map<string, RegisteredCallback>(),
        afterCompletion: new Map<string, RegisteredCallback>(),
    };

    let workFailure: { error: unknown } | undefined;

    const run = async (trx: Transaction<unknown>): Promise<R> => {

        await checkLive(trx);

        const context = {
            trx,
            principal,
            database,
            ...callbacks,
        };

        try {
            return await transactionStorage.run(context, call);
        }
        catch (error) {
            workFailure = { error };
            throw error;
        }
    };

    try {
        const result = principal.type === 'service'
            ? await database.asService(`${operation} (${principal.reason})`, run)
            : await database.asUser(principal, run);

        await runCallbacks('afterCommit', callbacks.afterCommit);

        return result;
    }
    catch (error) {
        // Kysely rethrows the work's error after rollback. A driver failure can leave the outcome unknown.
        if (workFailure && workFailure.error === error)
            await runCallbacks('afterRollback', Array.from(callbacks.afterRollback).reverse());

        throw error;
    }
    finally {
        await runCallbacks('afterCompletion', callbacks.afterCompletion);
    }
}



async function runCallbacks(phase: string, callbacks: Iterable<[string, RegisteredCallback]>): Promise<void> {

    // An independent transaction can still have its caller's context on the stack.
    for (const [key, callback] of callbacks) {
        try {
            await transactionStorage.exit(callback);
        }
        catch (error) {
            log.error(`${phase} callback failed`, {
                key,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    }
}



function samePrincipal(open: Principal, next: Principal): boolean {
    switch (open.type) {
        case 'user':     return next.type === 'user' && next.userRid === open.userRid;
        case 'delegate': return next.type === 'delegate' && next.userRid === open.userRid && next.via === open.via;
        case 'service':  return next.type === 'service';
    }
}
