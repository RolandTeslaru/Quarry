import { BadRequestException, ConflictException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Catalog, Dataset } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { literal } from '@quarry/integrations/core/duckdb';
import { DuckDb } from '@quarry/platform-kernel/infra/duckdb';
import { DatasetHarness } from '../support/dataset-fixtures';

/**
 * A job's output files, as DatasetsOutputMiddleware registers them: each under the name the job gave it. A run's
 * Parquet parts are named for the run, so an incremental run's appends add to the earlier runs' files, and an append
 * bringing a name the dataset already has is refused, never put over the earlier file.
 */
describe('job outputs', () => {

    let harness: DatasetHarness;
    let user: Principal.User;

    beforeAll(async () => {
        harness = await DatasetHarness.start();
        user = await harness.createUser();
    });

    afterAll(async () => {
        await harness.stop();
    });

    // One run of a job writing the dataset: its transaction opened as the recipe says, each part written into storage
    // where the job PUTs it (one row: its id), registered as the job announces it, then committed.
    async function runJob(datasetRid: Dataset.Rid, type: 'snapshot' | 'append', parts: Record<string, number>): Promise<void> {
        const [opened] = await harness.transaction.openMany(user, [{
            targetRid: datasetRid,
            type,
        }]);

        for (const [name, id] of Object.entries(parts)) {
            const key = Catalog.getStorageKey(datasetRid, opened.rid, name);
            const url = harness.get(Lake).url(key);

            await harness.get(DuckDb).with((connection) => connection.run(`COPY (SELECT ${id} AS id) TO ${literal(url)} (FORMAT parquet)`));

            await harness.transaction.write.registerFile(user, datasetRid, opened.rid, name, 1);
        }

        await harness.datasets.commitMany(user, { [datasetRid]: opened.rid });
    }

    async function getVersion(datasetRid: Dataset.Rid) {
        return harness.datasets.getVersion(user, datasetRid);
    }

    it('refuses mixed formats when the dataset commits shared Catalog writes', async () => {

        const { datasets } = await harness.createDatasets(user, ['orders']);

        const writer = harness.datasets
            .begin(user, datasets.orders, 'snapshot', { type: 'user-api' })
            .writeFromJson('first.jsonl', [{ id: 1 }])
            .writeFromJsonToParquet('second.parquet', [{ id: 2 }]);

        await expect(writer.commit()).rejects.toBeInstanceOf(BadRequestException);

        expect(await harness.openTransactions(datasets.orders)).toBe(0);
        expect(await harness.datasets.getLatestTransaction(user, datasets.orders)).toBeNull();
    });



    it('keeps each file under the name the job gave it', async () => {
        const { datasets } = await harness.createDatasets(user, ['orders']);

        await runJob(datasets.orders, 'snapshot', { 'part-0-run1.parquet': 1, 'part-1-run1.parquet': 2 });

        const version = await getVersion(datasets.orders);

        expect(version.files.map((file) => file.logicalPath).sort()).toEqual(['part-0-run1.parquet', 'part-1-run1.parquet']);
        expect((await harness.datasets.getColumnStats(user, datasets.orders)).rowCount).toBe(2);
    });

    it("adds an incremental run's parts to the earlier runs': each run names its own", async () => {
        const { datasets } = await harness.createDatasets(user, ['orders']);

        await runJob(datasets.orders, 'snapshot', { 'part-0-run1.parquet': 1 });
        await runJob(datasets.orders, 'append',   { 'part-0-run2.parquet': 2 });
        await runJob(datasets.orders, 'append',   { 'part-0-run3.parquet': 3 });

        const version = await getVersion(datasets.orders);

        expect(version.sequence).toBe(3);
        expect(version.files.map((file) => file.logicalPath).sort()).toEqual([
            'part-0-run1.parquet',
            'part-0-run2.parquet',
            'part-0-run3.parquet',
        ]);
        expect((await harness.datasets.getColumnStats(user, datasets.orders)).rowCount).toBe(3);
    });

    it("refuses an append bringing a name the dataset already has: 409, and the earlier run's file stays", async () => {
        const { datasets } = await harness.createDatasets(user, ['orders']);

        await runJob(datasets.orders, 'snapshot', { 'part-0.parquet': 1 });

        await expect(runJob(datasets.orders, 'append', { 'part-0.parquet': 2 })).rejects.toBeInstanceOf(ConflictException);

        const version = await getVersion(datasets.orders);

        expect(version.sequence).toBe(1);
        expect(version.files.map((file) => file.logicalPath)).toEqual(['part-0.parquet']);
        expect((await harness.datasets.getColumnStats(user, datasets.orders)).rowCount).toBe(1);
    });

    it('lets a snapshot take any name again: it replaces every file', async () => {
        const { datasets } = await harness.createDatasets(user, ['orders']);

        await runJob(datasets.orders, 'snapshot', { 'part-0.parquet': 1 });
        await runJob(datasets.orders, 'snapshot', { 'part-0.parquet': 2 });

        const version = await getVersion(datasets.orders);

        expect(version.sequence).toBe(2);
        expect(version.files.map((file) => file.logicalPath)).toEqual(['part-0.parquet']);
        expect((await harness.datasets.getColumnStats(user, datasets.orders)).rowCount).toBe(1);
    });
});
