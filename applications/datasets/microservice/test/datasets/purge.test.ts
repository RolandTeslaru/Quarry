import { Readable } from 'node:stream';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Catalog, Dataset } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { TrashService } from '@quarry/platform-kernel/services/Library/services/trash/trash.service';
import { DatasetHarness } from '../support/dataset-fixtures';

/** A trashed dataset purged: every file under its storage root, then its rows; its Library row stays, the tombstone. */
describe('purging a dataset', () => {

    let harness: DatasetHarness;
    let user: Principal.User;

    beforeAll(async () => {
        harness = await DatasetHarness.start();
        user = await harness.createUser();
    });

    afterAll(async () => {
        await harness.stop();
    });



    function file(filename: string, text: string) {
        return { filename, stream: Readable.from([text]) };
    }

    async function countRows(rid: Dataset.Rid) {
        const { rows } = await sql<Record<string, string>>`
            select
                (select count(*) from datasets.dataset where rid = ${rid}) as datasets,
                (select count(*) from catalog.head where target_rid = ${rid}) as heads,
                (select count(*) from datasets.view where dataset_rid = ${rid}) as views,
                (select count(*) from catalog.transaction where target_rid = ${rid}) as transactions,
                (select count(*) from catalog.transaction_change c
                   join catalog.transaction t on t.rid = c.transaction_rid
                  where t.target_rid = ${rid}) as changes,
                (select count(*) from library.resource where rid = ${rid}) as resources`.execute(harness.getOwnerDatabase());

        return Object.fromEntries(Object.entries(rows[0]).map(([table, count]) => [table, Number(count)]));
    }



    it('deletes every file and row, and keeps the Library row', async () => {
        const { datasets } = await harness.createDatasets(user, ['orders']);
        const rid = datasets.orders;
        const lake = harness.get(Lake);

        await harness.datasets.upload(user, rid, 'snapshot', file('part-0.csv', 'id\na\n'));
        await harness.datasets.upload(user, rid, 'append', file('part-1.csv', 'id\nb\n'));

        expect((await lake.list(Catalog.getStorageRoot(rid))).length).toBeGreaterThanOrEqual(2);

        await sql`update library.resource set trashed_at = now() where rid = ${rid}`.execute(harness.getOwnerDatabase());
        await harness.get(TrashService).runPurgeHandler(rid);
        await harness.get(TrashService).runPurgeHandler(rid);

        expect(await lake.list(Catalog.getStorageRoot(rid))).toEqual([]);
        expect(await countRows(rid)).toEqual({
            datasets:     0,
            heads:        0,
            views:        0,
            transactions: 0,
            changes:      0,
            resources:    1,
        });
    });
});
