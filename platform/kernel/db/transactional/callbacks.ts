import { InternalServerErrorException } from '@nestjs/common';
import { ClsServiceManager } from 'nestjs-cls';
import { System } from '@quarry/shared/server/system';
import type { Principal } from '@quarry/platform-kernel/auth/principal';

type TransactionCallback<P extends Principal> = (principal: P) => unknown;
type RegisteredCallback                      = () => unknown;

const CALLBACKS = Symbol('transaction.callbacks');
const cls       = ClsServiceManager.getClsService();
const log       = System.log.withContext('Database');



export function afterCommit<P extends Principal>(principal: P, key: string, callback: TransactionCallback<P>): void {
    getCallbacks().afterCommit.set(key, () => callback(principal));
}



export function afterRollback<P extends Principal>(principal: P, key: string, callback: TransactionCallback<P>): void {
    getCallbacks().afterRollback.set(key, () => callback(principal));
}



export function afterCompletion<P extends Principal>(principal: P, key: string, callback: TransactionCallback<P>): void {
    getCallbacks().afterCompletion.set(key, () => callback(principal));
}



function getCallbacks(): TransactionCallbacks {

    const callbacks = cls.get<TransactionCallbacks>(CALLBACKS);

    if (!callbacks)
        throw new InternalServerErrorException('No open transaction');

    return callbacks;
}



export class TransactionCallbacks {

    public readonly afterCommit     = new Map<string, RegisteredCallback>();
    public readonly afterRollback   = new Map<string, RegisteredCallback>();
    public readonly afterCompletion = new Map<string, RegisteredCallback>();



    public async run<R>(execute: (call: () => Promise<R>) => Promise<R>, work: () => Promise<R>): Promise<R> {

        cls.set(CALLBACKS, this);

        let workFailure: { error: unknown } | undefined;

        try {
            const result = await execute(async () => {
                try {
                    return await work();
                }
                catch (error) {
                    workFailure = { error };
                    throw error;
                }
            });

            await runCallbacks('afterCommit', this.afterCommit);

            return result;
        }
        catch (error) {
            // The adapter rethrows the work's error after rollback. A driver failure can leave the outcome unknown.
            if (workFailure && workFailure.error === error)
                await runCallbacks('afterRollback', Array.from(this.afterRollback).reverse());

            throw error;
        }
        finally {
            await runCallbacks('afterCompletion', this.afterCompletion);
        }
    }
}



async function runCallbacks(phase: string, callbacks: Iterable<[string, RegisteredCallback]>): Promise<void> {

    // Independent commits may still have the caller's transaction on the stack.
    for (const [key, callback] of callbacks) {
        try {
            await cls.runWith({}, callback);
        }
        catch (error) {
            log.error(`${phase} callback failed`, {
                key,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    }
}
