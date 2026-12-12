import { ConflictException } from '@nestjs/common';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Dataset } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { mainDatabase } from '@quarry/platform-kernel/db/pool';
import { Repository, Transactional } from '@quarry/platform-kernel/db/transactional';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import type { LibraryDB } from '@quarry/platform-kernel/services/Library/library.db';
import { CatalogHarness } from '../support/catalog-fixtures';



class LibraryTransaction extends Repository<LibraryDB.Tables> {

    @Transactional()
    public async run(principal: Principal, work: () => Promise<void>): Promise<void> {
        await work();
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

        const read = (principal: Principal.User) => mainDatabase.asUser(principal, async trx => {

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



    it('refuses to join a transaction opened by a different user', async () => {

        const transaction = new LibraryTransaction();
        const member      = await harness.createUser('member');

        await expect(transaction.run(user, async () => {
            await harness.catalog.datasets.get(member, datasetRid);
        })).rejects.toThrow("can't join a transaction opened as another principal");
    });



    it('keeps audit writes and outbox payloads out of user transactions', async () => {

        await expect(mainDatabase.asUser(user, trx =>
            sql`insert into audit.access_event default values`.execute(trx),
        )).rejects.toThrow(/permission denied for table access_event/);

        await expect(mainDatabase.asUser(user, trx =>
            sql`select payload from durable.outbox`.execute(trx),
        )).rejects.toThrow(/permission denied for table outbox/);
    });



    it('allows system work across applications without granting migration access', async () => {

        const { rows } = await mainDatabase.asService('roles', async trx => {

            await sql`select 1 from forge.job limit 1`.execute(trx);

            return sql`
                select current_user as role, rid from catalog.dataset where rid = ${datasetRid}
            `.execute(trx);
        });

        expect(rows).toEqual([{
            role: 'quarry_service',
            rid:  datasetRid,
        }]);

        await expect(mainDatabase.asService('roles', trx =>
            sql`select * from catalog.kysely_migration`.execute(trx),
        )).rejects.toThrow(/permission denied for table kysely_migration/);
    });
});
