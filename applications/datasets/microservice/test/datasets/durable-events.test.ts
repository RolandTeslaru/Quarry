import { Readable } from 'node:stream';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Catalog, Dataset } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { DatasetHarness } from '../support/dataset-fixtures';

const LISTENER = 'test.catalog-dataset-updated';

/**
 * Dataset events: `catalog:dataset:updated` is published in the commit's own transaction,
 * once per committed transaction — never for an aborted one. Read from a test listener's messages.
 */
describe('dataset events', () => {

    let harness: DatasetHarness;
    let user: Principal.User;

    beforeAll(async () => {
        harness = await DatasetHarness.start();
        user = await harness.createUser();

        await sql`insert into durable.event_listener (topic, queue_name) values (${Dataset.DurableEvent.DatasetUpdated.topic}, ${LISTENER})`.execute(harness.getOwnerDatabase());
    });

    afterAll(async () => {
        await sql`delete from durable.event_listener where queue_name = ${LISTENER}`.execute(harness.getOwnerDatabase());
        await sql`delete from durable.outbox where queue_name = ${LISTENER}`.execute(harness.getOwnerDatabase());
        await harness.stop();
    });

    /** The dataset's `catalog:dataset:updated` messages the listener hasn't acked, oldest first. */
    async function getUpdates(datasetRid: Dataset.Rid): Promise<{ jobId: string; transaction: Catalog.Transaction }[]> {
        const { rows } = await sql<{ job_id: string; payload: { transaction: Catalog.Transaction } }>`
            select job_id, payload from durable.outbox
             where queue_name = ${LISTENER} and payload -> 'transaction' ->> 'targetRid' = ${datasetRid}
             order by id`.execute(harness.getOwnerDatabase());

        return rows.map((row) => ({ jobId: row.job_id, transaction: row.payload.transaction }));
    }

    it('publishes each commit, with the transaction as committed — its id the transaction\'s RID', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);
        const [first] = await harness.transaction.openMany(user, [{
            targetRid: datasets.a,
            type:       'snapshot',
        }]);

        await harness.datasets.commitMany(user, { [datasets.a]: first.rid });

        const [second] = await harness.transaction.openMany(user, [{
            targetRid: datasets.a,
            type:       'append',
        }]);

        await harness.datasets.commitMany(user, { [datasets.a]: second.rid });

        expect(await getUpdates(datasets.a)).toMatchObject([
            {
                jobId: first.rid,
                transaction: {
                    rid:       first.rid,
                    targetRid: datasets.a,
                    branch:    'main',
                    type:      'snapshot',
                    status:    'committed',
                    sequence:  1,
                },
            },
            {
                jobId: second.rid,
                transaction: {
                    rid:       second.rid,
                    targetRid: datasets.a,
                    branch:    'main',
                    type:      'append',
                    status:    'committed',
                    sequence:  2,
                },
            },
        ]);
    });



    it('rolls back the head and the detected view together if the view write fails', async () => {

        const { datasets } = await harness.createDatasets(user, ['orders']);
        const views        = harness.datasets.views;
        const insert       = views.insertDetected.bind(views);
        const failure      = new Error('View failed');

        const write = vi.spyOn(views, 'insertDetected').mockImplementationOnce(async (...args) => {
            await insert(...args);
            throw failure;
        });

        try {
            await expect(harness.datasets.upload(user, datasets.orders, 'snapshot', {
                filename: 'orders.csv',
                stream:   Readable.from(['id,amount\n1,19\n']),
            })).rejects.toBe(failure);
        }
        finally {
            write.mockRestore();
        }

        const dataset = await harness.datasets.get(user, datasets.orders);
        const { rows } = await sql`
            select rid from datasets.view where dataset_rid = ${dataset.rid}
        `.execute(harness.getOwnerDatabase());

        expect(dataset.lastSequence).toBe(0);
        expect(rows).toEqual([]);
        expect(await getUpdates(dataset.rid)).toEqual([]);
    });



    it('publishes nothing for an aborted transaction', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);
        const [aborted] = await harness.transaction.openMany(user, [{
            targetRid: datasets.a,
            type:       'snapshot',
        }]);

        await harness.transaction.abortMany(user, { [datasets.a]: aborted.rid });

        expect(await getUpdates(datasets.a)).toEqual([]);
    });

    it('publishes nothing when the commit fails: a batch is all or none', async () => {
        const { datasets } = await harness.createDatasets(user, ['a', 'b']);
        const [a, b] = await harness.transaction.openMany(user, [
            {
                targetRid: datasets.a,
                type:       'snapshot',
            },
            {
                targetRid: datasets.b,
                type:       'snapshot',
            },
        ]);

        await harness.transaction.abortMany(user, { [datasets.b]: b.rid });
        await expect(harness.datasets.commitMany(user, { [datasets.a]: a.rid, [datasets.b]: b.rid })).rejects.toThrow();

        expect(await getUpdates(datasets.a)).toEqual([]);
        expect(await harness.transactionStatus(a.rid)).toBe('open');
    });
});
