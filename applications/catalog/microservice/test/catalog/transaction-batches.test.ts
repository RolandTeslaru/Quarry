import { ConflictException, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Catalog, type Dataset, Forge } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { CatalogHarness } from '../support/catalog-fixtures';

const SNAPSHOT: Catalog.Transaction.Opening = { type: 'snapshot' };
const INCREMENTAL: Catalog.Transaction.Opening = { type: 'append', incrementalColumn: 'updated_at' };


/**
 * Catalog's batch write protocol, which jobs' runtimes write their outputs with: openBatch is all or none, and
 * leased; heartbeatBatch renews the lease; a lapsed transaction takes nothing more and frees its dataset for the
 * next writer; abortBatch skips what's finished, so it's safe to repeat.
 */
describe('transaction batches', () => {

    let harness: CatalogHarness;
    let user: Principal.User;

    beforeAll(async () => {
        harness = await CatalogHarness.start();
        user = await harness.createUser();
    });

    afterAll(async () => {
        await harness.stop();
    });



    async function openOne(datasetRid: Dataset.Rid, opening = SNAPSHOT): Promise<Catalog.Transaction> {

        const [opened] = await harness.transaction.openBatch(user, { [datasetRid]: opening });

        return opened;
    }

    // As if its writer stopped renewing it a while ago.
    async function lapse(transaction: Catalog.Transaction): Promise<void> {
        await sql`update catalog.transaction set expires_at = now() - interval '1 second' where rid = ${transaction.rid}`.execute(harness.getOwnerDatabase());
    }

    async function getExpiry(transaction: Catalog.Transaction): Promise<Date> {

        const { rows } = await sql<{ expires_at: Date }>`select expires_at from catalog.transaction where rid = ${transaction.rid}`.execute(harness.getOwnerDatabase());

        return rows[0].expires_at;
    }



    describe('incremental cursor', () => {

        // An incremental append on the dataset, committed with this cursor.
        async function appendWith(datasetRid: Dataset.Rid, incrementalCursor: string | null): Promise<void> {

            const append = await openOne(datasetRid, INCREMENTAL);

            await harness.transaction.commitBatch(user, { [datasetRid]: append.rid }, { [datasetRid]: incrementalCursor });
        }

        it('returns the newest committed cursor, and null before there is one', async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);

            expect(await harness.transaction.getIncrementalCursors(user, [datasets.a])).toEqual({ [datasets.a]: null });

            await appendWith(datasets.a, '1');
            await appendWith(datasets.a, '2');

            expect(await harness.transaction.getIncrementalCursors(user, [datasets.a])).toEqual({ [datasets.a]: '2' });
        });

        it('ignores an open or aborted append', async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);

            await appendWith(datasets.a, '1');

            const append = await openOne(datasets.a, INCREMENTAL);

            await harness.transaction.abortBatch(user, { [datasets.a]: append.rid });

            expect(await harness.transaction.getIncrementalCursors(user, [datasets.a])).toEqual({ [datasets.a]: '1' });
        });

        it('forgets the cursor after a snapshot: it replaced what the cursor described', async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);

            await appendWith(datasets.a, '1');

            const snapshot = await openOne(datasets.a);

            await harness.transaction.commitBatch(user, { [datasets.a]: snapshot.rid });

            expect(await harness.transaction.getIncrementalCursors(user, [datasets.a])).toEqual({ [datasets.a]: null });
        });
    });



    describe('openBatch', () => {

        it("opens one leased transaction on each dataset, recording the opener's provenance", async () => {
            const { datasets } = await harness.createDatasets(user, ['a', 'b']);
            const provenance: Catalog.Transaction.Provenance = {
                type:     'forge-job',
                buildRid: Forge.Build.createRid(),
                jobRid:   Forge.Job.createRid(),
            };
            const job = { ...user, provenance };

            const [a, b] = await harness.transaction.openBatch(job, {
                [datasets.a]: SNAPSHOT,
                [datasets.b]: INCREMENTAL,
            });

            expect(a).toMatchObject({ datasetRid: datasets.a, status: 'open', branch: 'main', provenance });
            expect(b).toMatchObject({ datasetRid: datasets.b, status: 'open', type: 'append' });
            expect(a.expiresAt!.getTime()).toBeGreaterThan(Date.now());
        });

        it('opens none if one dataset is already being written: 409 naming it, and the writer keeps its transaction', async () => {
            const { datasets } = await harness.createDatasets(user, ['free', 'busy']);
            const writing = await openOne(datasets.busy);

            const attempt = harness.transaction.openBatch(user, {
                [datasets.free]: SNAPSHOT,
                [datasets.busy]: SNAPSHOT,
            });

            await expect(attempt).rejects.toBeInstanceOf(ConflictException);
            await expect(attempt).rejects.toThrow(datasets.busy);
            expect(await harness.openTransactions(datasets.free)).toBe(0);
            expect(await harness.transactionStatus(writing.rid)).toBe('open');
        });

        it('aborts a lapsed transaction first: its writer stopped renewing it', async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);
            const lapsed = await openOne(datasets.a);

            await lapse(lapsed);

            const next = await openOne(datasets.a);

            expect(await harness.transactionStatus(lapsed.rid)).toBe('aborted');
            expect(next.status).toBe('open');
        });

        it('refuses a trashed dataset: 404, opening none', async () => {
            const { datasets } = await harness.createDatasets(user, ['live', 'gone']);

            await harness.library.trash(user, datasets.gone);

            await expect(harness.transaction.openBatch(user, {
                [datasets.live]: SNAPSHOT,
                [datasets.gone]: SNAPSHOT,
            })).rejects.toBeInstanceOf(NotFoundException);
            expect(await harness.openTransactions(datasets.live)).toBe(0);
        });

        it("records a person's own open as theirs, through the API", async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);
            const open = await openOne(datasets.a);

            expect(open.provenance).toEqual({ type: 'user-api' });
        });

        it('opens nothing for an empty batch', async () => {
            await expect(harness.transaction.openBatch(user, {})).resolves.toEqual([]);
        });
    });



    describe('leases', () => {

        it('a heartbeat pushes the lease a full lease ahead', async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);
            const open = await openOne(datasets.a);

            await sql`update catalog.transaction set expires_at = now() + interval '1 second' where rid = ${open.rid}`.execute(harness.getOwnerDatabase());
            await harness.transaction.heartbeatBatch(user, { [datasets.a]: open.rid });

            const expiry = await getExpiry(open);

            expect(expiry.getTime()).toBeGreaterThan(Date.now() + 30_000);
        });

        it("a lapsed one can't be renewed: 409", async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);
            const open = await openOne(datasets.a);

            await lapse(open);

            await expect(harness.transaction.heartbeatBatch(user, { [datasets.a]: open.rid })).rejects.toBeInstanceOf(ConflictException);
        });

        it("a lapsed one can't be committed: 409, and it stays as it was", async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);
            const open = await openOne(datasets.a);

            await lapse(open);

            await expect(harness.transaction.commitBatch(user, { [datasets.a]: open.rid })).rejects.toBeInstanceOf(ConflictException);
            expect(await harness.transactionStatus(open.rid)).toBe('open');
        });

        it('a lapsed one can still be aborted', async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);
            const open = await openOne(datasets.a);

            await lapse(open);
            await harness.transaction.abortBatch(user, { [datasets.a]: open.rid });

            expect(await harness.transactionStatus(open.rid)).toBe('aborted');
        });
    });



    describe('abortBatch', () => {

        it('aborts the open ones and leaves committed ones alone', async () => {
            const { datasets } = await harness.createDatasets(user, ['a', 'b']);
            const [a, b] = await harness.transaction.openBatch(user, {
                [datasets.a]: SNAPSHOT,
                [datasets.b]: SNAPSHOT,
            });

            await harness.transaction.commit(user, datasets.b, b.rid, null);
            await harness.transaction.abortBatch(user, { [datasets.a]: a.rid, [datasets.b]: b.rid });

            expect(await harness.transactionStatus(a.rid)).toBe('aborted');
            expect(await harness.transactionStatus(b.rid)).toBe('committed');
        });

        it('is safe to repeat', async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);
            const a = await openOne(datasets.a);

            await harness.transaction.abortBatch(user, { [datasets.a]: a.rid });
            await expect(harness.transaction.abortBatch(user, { [datasets.a]: a.rid })).resolves.toBeUndefined();
            expect(await harness.transactionStatus(a.rid)).toBe('aborted');
        });

        it('only aborts a transaction through its own dataset', async () => {
            const { datasets } = await harness.createDatasets(user, ['a', 'other']);
            const a = await openOne(datasets.a);

            await harness.transaction.abortBatch(user, { [datasets.other]: a.rid });

            expect(await harness.transactionStatus(a.rid)).toBe('open');
        });

        it('does nothing for an empty batch', async () => {
            await expect(harness.transaction.abortBatch(user, {})).resolves.toBeUndefined();
        });
    });
});
