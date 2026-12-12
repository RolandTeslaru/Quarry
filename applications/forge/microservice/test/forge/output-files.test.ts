import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Catalog, Dataset, Forge } from '@quarry/shared/domain';
import { literal } from '@quarry/integrations/core/duckdb';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { DuckDb } from '@quarry/datasets-microservice/storage/duckdb';
import { ForgeHarness } from '../support/forge-fixtures';

/**
 * How a job's runner writes its outputs, as the job's scoped principal, through Catalog: the output's transaction
 * opened, a signed write URL per file into it, each file registered (its footer read, one schema per output), then
 * committed before the job finishes.
 */
describe('output files', () => {

    let harness: ForgeHarness;
    let admin: Principal.User;
    let duckdb: DuckDb;

    beforeAll(async () => {
        harness = await ForgeHarness.start();
        admin = await harness.createUser();
        duckdb = new DuckDb(harness.get(Lake));          // from the Datasets module
    });

    afterAll(async () => {
        await duckdb.onModuleDestroy();
        await harness.stop();
    });

    /** A claimed job reading `raw` and writing `out`, its runner's principal (the job's token), and its output's transaction, opened. */
    async function runningJob() {
        const { projectRid, datasets } = await harness.createDatasets(admin, ['raw', 'out'], ['raw']);

        await harness.publish(admin, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['out'] }]);

        const { jobs } = await harness.build(admin, [datasets.out]);
        const { job, recipe, token } = (await harness.forge.claimJob(Object.values(jobs)[0].rid, 1))!;

        const principal = await harness.getRuntimePrincipal(token);
        const [opened]  = await harness.transactions.openMany(principal, Forge.Recipe.getDatasetOutputs(recipe));
        const transactionRid = opened.rid;

        return { datasets, job, principal, transactionRid };
    }

    /** Puts a real Parquet file where the job's runtime would: under the output's transaction. */
    async function writeParquet(datasetRid: Dataset.Rid, transactionRid: Catalog.Transaction.Rid, filename: string, select: string): Promise<void> {
        const key = Catalog.getStorageKey(datasetRid, transactionRid, filename);
        const url = harness.get(Lake).url(key);

        await duckdb.with((connection) => connection.run(`COPY (${select}) TO ${literal(url)} (FORMAT parquet)`));
    }

    it("hands the token a signed PUT for a file in the output's open transaction", async () => {
        const { datasets, principal, transactionRid } = await runningJob();

        const url = await harness.transactions.getSignedWriteUrl(principal, datasets.out, transactionRid, 'part-0.parquet');

        expect(url).toContain(`/${datasets.out}/${transactionRid}/part-0.parquet?`);
        expect(url).toContain('X-Amz-Signature=');
    });

    it('refuses the token a write to its input, which its scope only reads: 403', async () => {
        const { datasets, principal, transactionRid } = await runningJob();

        await expect(harness.transactions.getSignedWriteUrl(principal, datasets.raw, transactionRid, 'part-0.parquet'))
            .rejects.toMatchObject({ status: 403 });
    });

    it("refuses a transaction that isn't open any more: 409", async () => {
        const { datasets, principal, transactionRid } = await runningJob();

        await harness.transactions.abortMany(principal, { [datasets.out]: transactionRid });

        await expect(harness.transactions.getSignedWriteUrl(principal, datasets.out, transactionRid, 'part-0.parquet'))
            .rejects.toMatchObject({ status: 409 });
    });

    it('commits the registered files under the schema their footers give', async () => {
        const { datasets, job, principal, transactionRid } = await runningJob();

        await writeParquet(datasets.out, transactionRid, 'part-0.parquet', `SELECT 1::BIGINT AS id, 'a' AS name`);
        await writeParquet(datasets.out, transactionRid, 'part-1.parquet', `SELECT 2::BIGINT AS id, 'b' AS name`);
        await harness.transactions.registerFile(principal, datasets.out, transactionRid, 'part-0.parquet', 100);
        await harness.transactions.registerFile(principal, datasets.out, transactionRid, 'part-1.parquet', 100);

        await harness.datasets.commitMany(principal, { [datasets.out]: transactionRid });
        await harness.forge.finishJob(job.rid, { attempt: 1, status: 'succeeded', failure: null });

        const view = await harness.version(admin, datasets.out);

        expect(view.sequence).toBe(1);
        expect(view.files.map((file) => file.logicalPath).sort()).toEqual(['part-0.parquet', 'part-1.parquet']);
        expect(view.files[0]).not.toHaveProperty('rowCount');
        expect((await harness.datasets.getColumnStats(admin, datasets.out)).rowCount).toBe(2);
        expect(view.schema).toEqual({
            columns: [
                { name: 'id', type: 'long', nullable: true },
                { name: 'name', type: 'string', nullable: true },
            ],
            reader:  { format: 'parquet' },
        });
    });

    it("refuses to commit output files with different columns: 400", async () => {
        const { datasets, principal, transactionRid } = await runningJob();

        await writeParquet(datasets.out, transactionRid, 'part-0.parquet', `SELECT 1::BIGINT AS id`);
        await writeParquet(datasets.out, transactionRid, 'part-1.parquet', `SELECT 'x' AS other`);
        await harness.transactions.registerFile(principal, datasets.out, transactionRid, 'part-0.parquet', 100);

        await harness.transactions.registerFile(principal, datasets.out, transactionRid, 'part-1.parquet', 100);

        await expect(harness.datasets.commitMany(principal, { [datasets.out]: transactionRid }))
            .rejects.toMatchObject({ status: 400 });

        expect(await harness.datasets.getLatestTransaction(admin, datasets.out)).toBeNull();
    });
});
