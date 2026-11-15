import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Catalog, Dataset, Forge } from '@quarry/shared/domain';
import { literal } from '@quarry/integrations/core/duckdb';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { FileStorage } from '@quarry/platform-kernel/infra/file-storage';
import { DuckDb } from '@quarry/catalog-microservice/catalog/storage/duckdb';
import { ForgeHarness } from '../support/forge-fixtures';

/**
 * How a job's runtime writes its outputs, with the job's scoped token, through Catalog: the output's transaction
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
        duckdb = new DuckDb(harness.get(FileStorage));          // Catalog's — not in Forge's context
    });

    afterAll(async () => {
        await duckdb.onModuleDestroy();
        await harness.stop();
    });

    /** A claimed job reading `raw` and writing `out`, its runtime's API with the job's token, and its output's transaction, opened. */
    async function runningJob() {
        const { projectRid, datasets } = await harness.createDatasets(admin, ['raw', 'out'], ['raw']);

        await harness.publish(admin, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['out'] }]);

        const { jobs } = await harness.build(admin, [datasets.out]);
        const { job, recipe, token } = await harness.forge.claimJob(Object.values(jobs)[0].rid, 1);

        const api = harness.getRuntimeApi(token);
        const { transactions: [opened] } = await Catalog.API.Transaction.open(api, { openings: Forge.Recipe.getDatasetOutputs(recipe) });
        const transactionRid = opened.rid;

        return { datasets, job, api, transactionRid };
    }

    /** Puts a real Parquet file where the job's runtime would: under the output's transaction. */
    async function writeParquet(datasetRid: Dataset.Rid, transactionRid: Catalog.Transaction.Rid, filename: string, select: string): Promise<void> {
        const key = Dataset.getStorageKey(datasetRid, transactionRid, filename);
        const url = harness.get(FileStorage).url(key);

        await duckdb.with((connection) => connection.run(`COPY (${select}) TO ${literal(url)} (FORMAT parquet)`));
    }

    it("hands the token a signed PUT for a file in the output's open transaction", async () => {
        const { datasets, api, transactionRid } = await runningJob();

        const { url } = await Catalog.API.Dataset.getSignedWriteUrl(api, datasets.out, transactionRid, { filename: 'part-0.parquet' });

        expect(url).toContain(`/${datasets.out}/${transactionRid}/part-0.parquet?`);
        expect(url).toContain('X-Amz-Signature=');
    });

    it('refuses the token a write to its input, which its scope only reads: 403', async () => {
        const { datasets, api, transactionRid } = await runningJob();

        await expect(Catalog.API.Dataset.getSignedWriteUrl(api, datasets.raw, transactionRid, { filename: 'part-0.parquet' }))
            .rejects.toMatchObject({ response: { status: 403 } });
    });

    it("refuses a transaction that isn't open any more: 409", async () => {
        const { datasets, api, transactionRid } = await runningJob();

        await Catalog.API.Transaction.abort(api, { transactions: { [datasets.out]: transactionRid } });

        await expect(Catalog.API.Dataset.getSignedWriteUrl(api, datasets.out, transactionRid, { filename: 'part-0.parquet' }))
            .rejects.toMatchObject({ response: { status: 409 } });
    });

    it('commits the registered files under the schema their footers give', async () => {
        const { datasets, job, api, transactionRid } = await runningJob();

        await writeParquet(datasets.out, transactionRid, 'part-0.parquet', `SELECT 1::BIGINT AS id, 'a' AS name`);
        await writeParquet(datasets.out, transactionRid, 'part-1.parquet', `SELECT 2::BIGINT AS id, 'b' AS name`);
        await Catalog.API.Dataset.registerFile(api, datasets.out, transactionRid, { filename: 'part-0.parquet', bytes: 100 });
        await Catalog.API.Dataset.registerFile(api, datasets.out, transactionRid, { filename: 'part-1.parquet', bytes: 100 });

        await Catalog.API.Transaction.commit(api, { transactions: { [datasets.out]: transactionRid } });
        await harness.forge.finishJob(job.rid, { attempt: 1, status: 'succeeded', failure: null });

        const view = await harness.view(admin, datasets.out);

        expect(view.sequence).toBe(1);
        expect(view.files.map((file) => file.logicalPath).sort()).toEqual([`${transactionRid}/part-0.parquet`, `${transactionRid}/part-1.parquet`]);
        expect(view.files.map((file) => file.rowCount)).toEqual([1, 1]);
        expect(view.schema).toEqual({
            columns: [
                { name: 'id', type: 'long', nullable: true },
                { name: 'name', type: 'string', nullable: true },
            ],
            reader:  { format: 'parquet' },
        });
    });

    it("refuses a file whose columns differ from the output's other files: 400", async () => {
        const { datasets, api, transactionRid } = await runningJob();

        await writeParquet(datasets.out, transactionRid, 'part-0.parquet', `SELECT 1::BIGINT AS id`);
        await writeParquet(datasets.out, transactionRid, 'part-1.parquet', `SELECT 'x' AS other`);
        await Catalog.API.Dataset.registerFile(api, datasets.out, transactionRid, { filename: 'part-0.parquet', bytes: 100 });

        await expect(Catalog.API.Dataset.registerFile(api, datasets.out, transactionRid, { filename: 'part-1.parquet', bytes: 100 }))
            .rejects.toMatchObject({ response: { status: 400 } });
    });
});
