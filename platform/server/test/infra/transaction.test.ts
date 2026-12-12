import { afterAll, describe, expect, it } from 'vitest';
import { Holocron } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { type Database, destroyPool, mainDatabase } from '@quarry/platform-kernel/db/pool';
import { afterCommit, afterCompletion, afterRollback } from '@quarry/platform-kernel/db/transactional';
import { getTransactionContext, runInTransaction } from '@quarry/platform-kernel/db/transactional/transaction';

const SERVICE = Principal.SELF('transaction.test');



function run<R>(work: () => Promise<R>, database: Database = mainDatabase): Promise<R> {
    return runInTransaction(database, SERVICE, 'test', async () => {}, work);
}



describe('transaction callbacks', () => {

    afterAll(destroyPool);



    it('shares keys across joined calls and waits for commit callbacks before completion', async () => {

        const events: string[] = [];

        const result = await run(async () => {
            afterCommit(SERVICE, 'relay', () => events.push('replaced'));
            afterRollback(SERVICE, 'relay', () => events.push('rollback'));
            afterCompletion(SERVICE, 'relay', () => events.push('complete'));

            await run(async () => {
                afterCommit(SERVICE, 'relay', async () => {
                    await Promise.resolve();
                    events.push('commit');
                });
            });

            expect(events).toEqual([]);

            return 'saved';
        });

        expect(result).toBe('saved');
        expect(events).toEqual(['commit', 'complete']);
    });



    it('passes the principal selected for each hook, including when a joined call replaces a registration', async () => {

        const account  = Holocron.ACCOUNT;
        const delegate = Principal.delegate(account.userRid, 'transaction.test');

        const actors: Principal[] = [];

        await run(async () => {
            afterCommit(SERVICE, 'publish', principal => actors.push(principal));
            afterCompletion(delegate, 'release', principal => actors.push(principal));

            await run(async () => {
                afterCommit(account, 'publish', principal => actors.push(principal));
            });
        });

        const failure = new Error('cancel');

        await expect(run(async () => {
            afterRollback(delegate, 'undo', principal => actors.push(principal));

            throw failure;
        })).rejects.toBe(failure);

        expect(actors).toEqual([account, delegate, delegate]);
    });



    it('unwinds joined work in reverse order and preserves the original error if cleanup fails', async () => {

        const events: string[] = [];
        const failure          = new Error('cancel');

        await expect(run(async () => {
            afterCommit(SERVICE, 'publish', () => events.push('commit'));
            afterRollback(SERVICE, 'parent', () => events.push('parent'));
            afterCompletion(SERVICE, 'release', () => events.push('complete'));

            await run(async () => {
                afterRollback(SERVICE, 'child', () => {
                    events.push('child');
                    throw new Error('cleanup failed');
                });
            });

            throw failure;
        })).rejects.toBe(failure);

        expect(events).toEqual(['child', 'parent', 'complete']);
    });



    it('keeps an independent commit and its callbacks outside the enclosing rollback', async () => {

        const independent      = { ...mainDatabase };
        const events: string[] = [];

        await expect(run(async () => {
            afterRollback(SERVICE, 'outer', () => events.push('rollback'));

            await run(async () => {
                afterCommit(SERVICE, 'inner', () => {
                    expect(getTransactionContext).toThrow('No open transaction');
                    events.push('commit');
                });
            }, independent);

            throw new Error('cancel');
        })).rejects.toThrow('cancel');

        expect(events).toEqual(['commit', 'rollback']);
    });



    it('only runs completion when the transaction result is unknown', async () => {

        const events: string[] = [];
        const failure          = new Error('commit response lost');

        const database: Database = {
            ...mainDatabase,
            asService: async (reason, work) => {
                await mainDatabase.asService(reason, work);
                throw failure;
            },
        };

        await expect(run(async () => {
            afterCommit(SERVICE, 'publish', () => events.push('commit'));
            afterRollback(SERVICE, 'undo', () => events.push('rollback'));
            afterCompletion(SERVICE, 'release', () => events.push('complete'));
        }, database)).rejects.toBe(failure);

        expect(events).toEqual(['complete']);
    });
});
