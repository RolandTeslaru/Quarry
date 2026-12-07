import { ConflictException, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Catalog, type Dataset, Forge } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { CatalogHarness } from '../support/catalog-fixtures';

const SNAPSHOT: Catalog.Transaction.Opening = { type: 'snapshot' };
const BASE: Catalog.Transaction.Opening   = { type: 'snapshot', incrementalColumn: 'updated_at' };
const APPEND: Catalog.Transaction.Opening = { type: 'append' };


/**
 * Catalog's batch write protocol, which jobs' runtimes write their outputs with: openMany is all or none, and
 * leased; heartbeatMany renews the lease; a lapsed transaction takes nothing more and frees its dataset for the
 * next writer; abortMany skips what's finished, so it's safe to repeat.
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

        const [opened] = await harness.transaction.openMany(user, { [datasetRid]: opening });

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

        // Opens and commits one transaction on the dataset, with this cursor if one is given.
        async function commitWith(datasetRid: Dataset.Rid, opening: Catalog.Transaction.Opening, cursor?: string | null): Promise<void> {

            const opened  = await openOne(datasetRid, opening);
            const cursors = cursor === undefined ? {} : { [datasetRid]: cursor };

            await harness.transaction.commitMany(user, { [datasetRid]: opened.rid }, cursors);
        }

        async function getCursor(datasetRid: Dataset.Rid, column = 'updated_at'): Promise<string | null> {
            return harness.transaction.getIncrementalCursor(user, datasetRid, column);
        }

        it("is null before a base, then the base's own, then the newest append's", async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);

            expect(await getCursor(datasets.a)).toBeNull();

            await commitWith(datasets.a, BASE, '1');

            expect(await getCursor(datasets.a)).toBe('1');

            await commitWith(datasets.a, APPEND, '2');
            await commitWith(datasets.a, APPEND, '3');

            expect(await getCursor(datasets.a)).toBe('3');
        });

        it('skips appends without a cursor, and aborted ones', async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);

            await commitWith(datasets.a, BASE, '1');
            await commitWith(datasets.a, APPEND);

            const aborted = await openOne(datasets.a, APPEND);

            await harness.transaction.abortMany(user, { [datasets.a]: aborted.rid });

            expect(await getCursor(datasets.a)).toBe('1');
        });

        it('is null when the base reads by another column: the column switched', async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);

            await commitWith(datasets.a, BASE, '2026-11-02 14:30');

            expect(await getCursor(datasets.a, 'id')).toBeNull();
        });

        it("continues from the newest base only: appends before it don't count", async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);

            await commitWith(datasets.a, BASE, '2026-11-01 09:00');
            await commitWith(datasets.a, APPEND, '2026-11-02 14:30');
            await commitWith(datasets.a, { type: 'snapshot', incrementalColumn: 'id' }, '812');

            expect(await getCursor(datasets.a, 'id')).toBe('812');
        });

        it('gets several datasets\' cursors at once, each by its own column', async () => {
            const { datasets } = await harness.createDatasets(user, ['a', 'b']);

            await commitWith(datasets.a, BASE, '1');
            await commitWith(datasets.b, { type: 'snapshot', incrementalColumn: 'id' }, '812');

            const cursors = await harness.transaction.getIncrementalCursors(user, {
                [datasets.a]: 'updated_at',
                [datasets.b]: 'updated_at',
            });

            expect(cursors).toEqual({ [datasets.a]: '1', [datasets.b]: null });
        });

        it('is null after a snapshot that starts no base: it replaced what the cursors described', async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);

            await commitWith(datasets.a, BASE, '1');
            await commitWith(datasets.a, APPEND, '2');
            await commitWith(datasets.a, SNAPSHOT);

            expect(await getCursor(datasets.a)).toBeNull();
        });
    });



    describe('openMany', () => {

        it("opens one leased transaction on each dataset, recording the opener's provenance", async () => {
            const { datasets } = await harness.createDatasets(user, ['a', 'b']);
            const provenance: Catalog.Transaction.Provenance = {
                type:     'forge-job',
                buildRid: Forge.Build.createRid(),
                jobRid:   Forge.Job.createRid(),
            };
            const job = { ...user, provenance };

            const [a, b] = await harness.transaction.openMany(job, {
                [datasets.a]: SNAPSHOT,
                [datasets.b]: BASE,
            });

            expect(a).toMatchObject({ datasetRid: datasets.a, status: 'open', branch: 'main', provenance, incremental: null });
            expect(b).toMatchObject({ datasetRid: datasets.b, status: 'open', type: 'snapshot', incremental: { column: 'updated_at', cursor: null } });
            expect(a.expiresAt!.getTime()).toBeGreaterThan(Date.now());
        });

        it('opens none if one dataset is already being written: 409 naming it, and the writer keeps its transaction', async () => {
            const { datasets } = await harness.createDatasets(user, ['free', 'busy']);
            const writing = await openOne(datasets.busy);

            const attempt = harness.transaction.openMany(user, {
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

            await expect(harness.transaction.openMany(user, {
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
            await expect(harness.transaction.openMany(user, {})).resolves.toEqual([]);
        });
    });



    describe('leases', () => {

        it('a heartbeat pushes the lease a full lease ahead', async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);
            const open = await openOne(datasets.a);

            await sql`update catalog.transaction set expires_at = now() + interval '1 second' where rid = ${open.rid}`.execute(harness.getOwnerDatabase());
            await harness.transaction.heartbeatMany(user, { [datasets.a]: open.rid });

            const expiry = await getExpiry(open);

            expect(expiry.getTime()).toBeGreaterThan(Date.now() + 30_000);
        });

        it("a lapsed one can't be renewed: 409", async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);
            const open = await openOne(datasets.a);

            await lapse(open);

            await expect(harness.transaction.heartbeatMany(user, { [datasets.a]: open.rid })).rejects.toBeInstanceOf(ConflictException);
        });

        it("a lapsed one can't be committed: 409, and it stays as it was", async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);
            const open = await openOne(datasets.a);

            await lapse(open);

            await expect(harness.transaction.commitMany(user, { [datasets.a]: open.rid })).rejects.toBeInstanceOf(ConflictException);
            expect(await harness.transactionStatus(open.rid)).toBe('open');
        });

        it('a lapsed one can still be aborted', async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);
            const open = await openOne(datasets.a);

            await lapse(open);
            await harness.transaction.abortMany(user, { [datasets.a]: open.rid });

            expect(await harness.transactionStatus(open.rid)).toBe('aborted');
        });
    });



    describe('abortMany', () => {

        it('aborts the open ones and leaves committed ones alone', async () => {
            const { datasets } = await harness.createDatasets(user, ['a', 'b']);
            const [a, b] = await harness.transaction.openMany(user, {
                [datasets.a]: SNAPSHOT,
                [datasets.b]: SNAPSHOT,
            });

            await harness.transaction.commitMany(user, { [datasets.b]: b.rid });
            await harness.transaction.abortMany(user, { [datasets.a]: a.rid, [datasets.b]: b.rid });

            expect(await harness.transactionStatus(a.rid)).toBe('aborted');
            expect(await harness.transactionStatus(b.rid)).toBe('committed');
        });

        it('is safe to repeat', async () => {
            const { datasets } = await harness.createDatasets(user, ['a']);
            const a = await openOne(datasets.a);

            await harness.transaction.abortMany(user, { [datasets.a]: a.rid });
            await expect(harness.transaction.abortMany(user, { [datasets.a]: a.rid })).resolves.toBeUndefined();
            expect(await harness.transactionStatus(a.rid)).toBe('aborted');
        });

        it('only aborts a transaction through its own dataset', async () => {
            const { datasets } = await harness.createDatasets(user, ['a', 'other']);
            const a = await openOne(datasets.a);

            await harness.transaction.abortMany(user, { [datasets.other]: a.rid });

            expect(await harness.transactionStatus(a.rid)).toBe('open');
        });

        it('does nothing for an empty batch', async () => {
            await expect(harness.transaction.abortMany(user, {})).resolves.toBeUndefined();
        });
    });
});
