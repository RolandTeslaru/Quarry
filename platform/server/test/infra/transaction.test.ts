import { ForbiddenException } from '@nestjs/common';
import { Propagation, Transactional, TransactionHost } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Holocron } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { afterCommit, afterCompletion, afterRollback, Repository } from '@quarry/platform-kernel/db/transactional';
import { TransactionCallbacks } from '@quarry/platform-kernel/db/transactional/callbacks';
import { MainServerHarness } from '../support/main-server-fixtures';

const SERVICE = Principal.SELF('transaction.test');



class RoleRepository extends Repository<unknown> {

    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async getServiceRole(principal: Principal.Service): Promise<string> {
        return this.getRole();
    }



    @Transactional()
    @Repository.Operation({ accepts: ['user'] })
    public async readOutbox(principal: Principal.User): Promise<void> {
        await sql`select payload from durable.outbox`.execute(this.trx);
    }



    public async getRole(): Promise<string> {

        const { rows } = await sql<{ role: string }>`select current_user as role`.execute(this.trx);

        return rows[0].role;
    }
}



function run<R>(work: () => Promise<R>, propagation = Propagation.Required): Promise<R> {
    return TransactionHost.getInstance().withTransaction(propagation, work);
}



describe('transactions', () => {

    let harness: MainServerHarness;

    beforeAll(async () => {
        harness = await MainServerHarness.start();
    });

    afterAll(async () => {
        await harness.stop();
    });



    it('drops the owner role before service work and restores the unprivileged role between calls', async () => {

        const repository = new RoleRepository();

        await run(async () => {
            expect(await repository.getRole()).toBe('quarry_user');
            expect(await repository.getServiceRole(SERVICE)).toBe('quarry_service');
            expect(await repository.getRole()).toBe('quarry_user');
        });
    });



    it('preserves the original database error when PostgreSQL has aborted the transaction', async () => {

        const repository = new RoleRepository();
        const user       = await harness.createUser();

        await expect(run(() => repository.readOutbox(user))).rejects.toBeInstanceOf(ForbiddenException);
    });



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



    it('defers callbacks until the outer commit and replaces matching keys in place', async () => {

        const events: string[] = [];

        await run(async () => {
            afterCommit(SERVICE, 'relay', () => events.push('replaced'));
            afterCommit(SERVICE, 'second', () => events.push('second'));

            await run(async () => {
                afterCommit(SERVICE, 'relay', () => events.push('relay'));
                afterRollback(SERVICE, 'undo', () => events.push('undo'));
                afterCompletion(SERVICE, 'release', () => events.push('complete'));
            }, Propagation.Nested);

            expect(events).toEqual([]);
        });

        expect(events).toEqual(['relay', 'second', 'complete']);
    });



    it('keeps the original registrations when the savepoint rolls back', async () => {

        const events: string[] = [];

        await run(async () => {
            afterCommit(SERVICE, 'relay', () => events.push('parent'));

            await expect(run(async () => {
                afterCommit(SERVICE, 'relay', () => events.push('child'));
                afterRollback(SERVICE, 'undo', () => events.push('undo'));
                afterCompletion(SERVICE, 'release', () => events.push('complete'));

                throw new Error('cancel');
            }, Propagation.Nested)).rejects.toThrow('cancel');

            expect(events).toEqual(['undo', 'complete']);
        });

        expect(events).toEqual(['undo', 'complete', 'parent']);
    });



    it('unwinds a released savepoint with its parent on outer rollback', async () => {

        const events: string[] = [];

        await expect(run(async () => {
            afterRollback(SERVICE, 'parent', () => events.push('parent'));

            await run(async () => {
                afterCommit(SERVICE, 'relay', () => events.push('commit'));
                afterRollback(SERVICE, 'child', () => events.push('child'));
                afterCompletion(SERVICE, 'release', () => events.push('complete'));
            }, Propagation.Nested);

            throw new Error('cancel');
        })).rejects.toThrow('cancel');

        expect(events).toEqual(['child', 'parent', 'complete']);
    });



    it('keeps an independent commit and its callbacks outside the enclosing rollback', async () => {

        const events: string[] = [];

        await expect(run(async () => {
            afterRollback(SERVICE, 'outer', () => events.push('rollback'));

            await run(async () => {
                afterCommit(SERVICE, 'inner', () => {
                    expect(TransactionHost.getInstance().isTransactionActive()).toBe(false);
                    events.push('commit');
                });
            }, Propagation.RequiresNew);

            throw new Error('cancel');
        })).rejects.toThrow('cancel');

        expect(events).toEqual(['commit', 'rollback']);
    });



    it('only runs completion when the transaction result is unknown', async () => {

        const events: string[] = [];
        const failure          = new Error('commit response lost');

        const callbacks = new TransactionCallbacks();

        await run(async () => {
            await expect(callbacks.run(async work => {
                await work();
                throw failure;
            }, async () => {
                afterCommit(SERVICE, 'publish', () => events.push('commit'));
                afterRollback(SERVICE, 'undo', () => events.push('rollback'));
                afterCompletion(SERVICE, 'release', () => events.push('complete'));
            })).rejects.toBe(failure);
        });

        expect(events).toEqual(['complete']);
    });
});
