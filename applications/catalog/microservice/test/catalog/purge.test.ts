import { Readable } from 'node:stream';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Dataset } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { TrashService } from '@quarry/platform-kernel/services/Library/services/trash/trash.service';
import { CatalogHarness } from '../support/catalog-fixtures';

/** A trashed dataset purged: every file under its storage root, then its rows; its Library row stays, the tombstone. */
describe('purging a dataset', () => {

    let harness: CatalogHarness;
    let user: Principal.User;

    beforeAll(async () => {
        harness = await CatalogHarness.start();
        user = await harness.createUser();
    });

    afterAll(async () => {
        await harness.stop();
    });



    function file(filename: string, text: string) {
        return { filename, stream: Readable.from([text]) };
    }

    // Rows left in each of Catalog's tables, and in the Library's, for the dataset.
    async function countRows(rid: Dataset.Rid) {
        const { rows } = await sql<Record<string, string>>`
            select
                (select count(*) from catalog.dataset where rid = ${rid}) as datasets,
                (select count(*) from catalog.branch where dataset_rid = ${rid}) as branches,
                (select count(*) from catalog.transaction where dataset_rid = ${rid}) as transactions,
                (select count(*) from catalog.transaction_change c
                   join catalog.transaction t on t.rid = c.transaction_rid
                  where t.dataset_rid = ${rid}) as changes,
                (select count(*) from library.resource where rid = ${rid}) as resources`.execute(harness.getOwnerDatabase());

        return Object.fromEntries(Object.entries(rows[0]).map(([table, count]) => [table, Number(count)]));
    }



    it('deletes every file and row, and keeps the Library row', async () => {
        const { datasets } = await harness.createDatasets(user, ['orders']);
        const rid = datasets.orders;
        const lake = harness.get(Lake);

        await harness.transaction.upload(user, rid, 'snapshot', file('part-0.csv', 'id\na\n'));
        await harness.transaction.upload(user, rid, 'append', file('part-1.csv', 'id\nb\n'));

        expect((await lake.list(Dataset.getStorageRoot(rid))).length).toBeGreaterThanOrEqual(2);

        await sql`update library.resource set trashed_at = now() where rid = ${rid}`.execute(harness.getOwnerDatabase());
        await harness.get(TrashService).runPurgeHandler(rid);
        await harness.get(TrashService).runPurgeHandler(rid);

        expect(await lake.list(Dataset.getStorageRoot(rid))).toEqual([]);
        expect(await countRows(rid)).toEqual({
            datasets:     0,
            branches:     0,
            transactions: 0,
            changes:      0,
            resources:    1,
        });
    });
});
