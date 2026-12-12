import { ConflictException } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql, type Transaction } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Dataset } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { db } from '@quarry/platform-kernel/db/pool';
import { setPrincipal } from '@quarry/platform-kernel/db/transactional/principal-scope';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import type { LibraryDB } from '@quarry/platform-kernel/services/Library/library.db';
import { CatalogHarness } from '../support/catalog-fixtures';



function readAs<R>(principal: Principal, work: (trx: Transaction<unknown>) => Promise<R>): Promise<R> {
    return db().transaction().execute(async trx => {
        await setPrincipal(trx, principal);

        return work(trx);
    });
}



class LibraryTransaction extends Repository<LibraryDB.Tables> {

    @Transactional()
    @Repository.Operation()
    public async run(principal: Principal, work: () => Promise<void>): Promise<void> {
        await work();
    }



    public async getIdentity() {

        const { rows } = await sql<{
            role:     string;
            user_rid: string;
            via:      string;
            scope:    string;
        }>`
            select current_user as role,
                   current_setting('app.user_rid') as user_rid,
                   current_setting('app.via') as via,
                   current_setting('app.scope') as scope
        `.execute(this.trx);

        return rows[0];
    }
}



describe('Shared database roles', () => {

    let harness:    CatalogHarness;
    let user:       Principal.User;
    let datasetRid: Dataset.Rid;

    beforeAll(async () => {

        harness = await CatalogHarness.start();
        user    = await harness.createUser();

        const { datasets } = await harness.createDatasets(user, ['orders']);

        datasetRid = datasets.orders;
    });

    afterAll(async () => {
        await harness.stop();
    });



    it('rolls back Catalog writes with the enclosing Library transaction', async () => {

        const transaction = new LibraryTransaction();
        const projectRid  = await harness.createProject(user);

        await expect(transaction.run(user, async () => {

            await harness.catalog.datasets.create(user, {
                parentRid:   projectRid,
                name:        'temporary',
                description: null,
            });

            throw new ConflictException('Cancel creation');
        })).rejects.toThrow('Cancel creation');

        const { rows } = await sql`
            select rid from library.resource where parent_rid = ${projectRid}
        `.execute(harness.getOwnerDatabase());

        expect(rows).toHaveLength(0);
    });



    it('keeps user grants in force across schemas', async () => {

        const member = await harness.createUser('member');

        const read = (principal: Principal.User) => readAs(principal, async trx => {

            const { rows } = await sql<{ rid: Dataset.Rid }>`
                select d.rid from catalog.dataset d
                join library.resource r on r.rid = d.rid
                where d.rid = ${datasetRid}
            `.execute(trx);

            return rows;
        });

        expect(await read(user)).toEqual([{ rid: datasetRid }]);
        expect(await read(member)).toEqual([]);
    });



    it('checks permissions inside user and delegate transactions without switching principals', async () => {

        const transaction = new LibraryTransaction();
        const gatekeeper  = harness.get(GatekeeperService);
        const delegate    = Principal.delegate(user.userRid, 'catalog.test');

        const scoped: Principal.User = {
            ...user,
            scope: { [datasetRid]: 'read' },
        };

        await transaction.run(scoped, async () => {
            await gatekeeper.assert(scoped, 'read', datasetRid);

            expect(await gatekeeper.can(scoped, 'write', datasetRid)).toBe(false);
        });

        await transaction.run(delegate, async () => {
            await gatekeeper.assert(delegate, 'write', datasetRid);
        });
    });



    it('switches roles, users and token scopes, then restores each caller', async () => {

        const transaction = new LibraryTransaction();
        const member      = await harness.createUser('member');
        const delegate    = Principal.delegate(member.userRid, 'catalog.test');
        const service     = Principal.SELF('roles');

        const scoped: Principal.User = {
            ...user,
            scope: { [datasetRid]: 'read' },
        };

        await transaction.run(scoped, async () => {

            const original = await transaction.getIdentity();

            expect(original.scope).toBe(JSON.stringify(scoped.scope));

            await transaction.run(member, async () => {
                expect((await transaction.getIdentity()).user_rid).toBe(member.userRid);
                expect((await transaction.getIdentity()).scope).toBe('');
            });

            await transaction.run(delegate, async () => {

                const delegated = await transaction.getIdentity();

                expect(delegated).toEqual({
                    role:     'quarry_user',
                    user_rid: member.userRid,
                    via:      'catalog.test',
                    scope:    '',
                });

                await transaction.run(service, async () => {
                    expect(await transaction.getIdentity()).toEqual({
                        role:     'quarry_service',
                        user_rid: '',
                        via:      '',
                        scope:    '',
                    });
                });

                expect(await transaction.getIdentity()).toEqual(delegated);
            });

            await expect(transaction.run(service, async () => {
                throw new ConflictException('cancel');
            })).rejects.toThrow('cancel');

            expect(await transaction.getIdentity()).toEqual(original);
        });
    });



    it('rejects overlapping siblings before they can change the connection identity', async () => {

        const transaction = new LibraryTransaction();
        const service     = Principal.SELF('roles');

        await transaction.run(user, async () => {

            const results = await Promise.allSettled([
                transaction.run(service, async () => {
                    expect((await transaction.getIdentity()).role).toBe('quarry_service');
                }),
                transaction.run(user, async () => {}),
            ]);

            expect(results[0].status).toBe('fulfilled');
            expect(results[1]).toMatchObject({
                status: 'rejected',
                reason: expect.objectContaining({ message: expect.stringContaining('Overlapping repository calls') }),
            });
            expect((await transaction.getIdentity()).user_rid).toBe(user.userRid);
        });
    });



    it('keeps audit writes and outbox payloads out of user transactions', async () => {

        await expect(readAs(user, trx =>
            sql`insert into audit.access_event default values`.execute(trx),
        )).rejects.toThrow(/permission denied for table access_event/);

        await expect(readAs(user, trx =>
            sql`select payload from durable.outbox`.execute(trx),
        )).rejects.toThrow(/permission denied for table outbox/);
    });



    it('allows system work across applications without granting migration access', async () => {

        const { rows } = await readAs(Principal.SELF('roles'), async trx => {

            await sql`select 1 from forge.job limit 1`.execute(trx);

            return sql`
                select current_user as role, rid from catalog.dataset where rid = ${datasetRid}
            `.execute(trx);
        });

        expect(rows).toEqual([{
            role: 'quarry_service',
            rid:  datasetRid,
        }]);

        await expect(readAs(Principal.SELF('roles'), trx =>
            sql`select * from catalog.kysely_migration`.execute(trx),
        )).rejects.toThrow(/permission denied for table kysely_migration/);
    });
});
