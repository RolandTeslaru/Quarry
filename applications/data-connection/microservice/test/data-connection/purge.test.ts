import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { TrashService } from '@quarry/platform-kernel/services/Library/services/trash/trash.service';
import { DataConnectionHarness } from '../support/data-connection-fixtures';

/**
 * A trashed source purged: its recipes taken down, then its row and its syncs'. Its datasets stay, with nothing
 * computing them and no upstream; its Library row stays, the tombstone.
 */
describe('purging a source', () => {

    let harness: DataConnectionHarness;
    let user: Principal.User;

    beforeAll(async () => {
        harness = await DataConnectionHarness.start();
        user = await harness.createUser();
    });

    afterAll(async () => {
        await harness.stop();
    });



    it("takes down its syncs' recipes and lineage, deletes it and its syncs, and keeps their datasets", async () => {
        const { source } = await harness.createSource(user);
        const first = await harness.createSync(user, source);
        const second = await harness.createSync(user, source);

        await harness.trash(user, source.rid);
        await harness.get(TrashService).purge(user, source.rid);

        for (const sync of [first, second]) {
            expect(await harness.getCurrentRecipe(user, sync.outputDatasetRid)).toBeNull();
            await expect(harness.catalog.datasets.get(user, sync.outputDatasetRid)).resolves.toMatchObject({ rid: sync.outputDatasetRid });
        }

        expect(await harness.countRows('library.lineage_edge', 'declared_by_rid', source.rid)).toBe(0);
        expect(await harness.countRows('data_connection.sync', 'source_rid', source.rid)).toBe(0);
        expect(await harness.countRows('data_connection.source', 'rid', source.rid)).toBe(0);
        expect(await harness.countRows('library.resource', 'rid', source.rid)).toBe(1);
    });

    it('runs again without failing: a crash is finished by rerunning it', async () => {
        const { source } = await harness.createSource(user);

        await harness.createSync(user, source);
        await harness.trash(user, source.rid);

        await harness.get(TrashService).runPurgeHandler(source.rid);
        await harness.get(TrashService).runPurgeHandler(source.rid);

        expect(await harness.countRows('data_connection.source', 'rid', source.rid)).toBe(0);
    });
});
