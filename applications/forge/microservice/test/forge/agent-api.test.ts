import { ConflictException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Catalog, type Dataset, Forge } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireEnv } from '@quarry/platform-kernel/db/table';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';
import { ForgeHarness } from '../support/forge-fixtures';

/**
 * The rules ForgeAgents rely on: an attempt is claimed once (and its message is
 * acked then), a stale attempt is refused (the fencing token).
 */
describe('the ForgeAgent API', () => {

    let harness: ForgeHarness;
    let user: Principal.User;

    beforeAll(async () => {
        harness = await ForgeHarness.start();
        user = await harness.createUser();
    });

    afterAll(async () => {
        await harness.stop();
    });

    /** One job, scheduled, its message sent — ready to be claimed. */
    async function scheduledJob() {
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'out'], ['raw']);

        await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['out'] }]);

        const { jobs } = await harness.build(user, [datasets.out]);

        return Object.values(jobs)[0];
    }

    it('grants a claim once per attempt: a second claim is refused', async () => {
        const job = await scheduledJob();

        const claimed = await harness.forge.claimJob(job.rid, 1);

        expect(claimed.job.status).toBe('running');
        expect(claimed.recipe.rid).toBe(job.recipeRid);
        await expect(harness.forge.claimJob(job.rid, 1)).rejects.toBeInstanceOf(ConflictException);
    });

    it("hands the runtime a token for the build's starter, not the recipe's publisher", async () => {
        const starter = await harness.createUser();
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'out'], ['raw']);

        await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['out'] }]);

        const { jobs } = await harness.build(starter, [datasets.out]);
        const claimed = await harness.forge.claimJob(Object.values(jobs)[0].rid, 1);
        const actingAs = await harness.get(IdentityService).verifyUserToken(claimed.token);

        expect(actingAs.userRid).toBe(starter.userRid);
    });

    it('acks its message when it is claimed — the sweep stops sending it', async () => {
        const job = await scheduledJob();

        expect(await harness.getOutboxMessage(job)).not.toBeNull();

        await harness.forge.claimJob(job.rid, 1);

        expect(await harness.getOutboxMessage(job)).toBeNull();
    });

    it('keeps its message when the claim is refused', async () => {
        const job = await scheduledJob();

        await expect(harness.forge.claimJob(job.rid, 2)).rejects.toBeInstanceOf(ConflictException);    // not this attempt
        expect(await harness.getOutboxMessage(job)).not.toBeNull();
    });

    it("refuses another attempt's claim, heartbeat and finish — the attempt is the fencing token", async () => {
        const job = await scheduledJob();

        await expect(harness.forge.claimJob(job.rid, 2)).rejects.toBeInstanceOf(ConflictException);

        await harness.forge.claimJob(job.rid, 1);

        expect(await harness.jobs.heartbeatJob(job.rid, 2)).toEqual({ action: 'stop' });
        await expect(harness.forge.finishJob(job.rid, { attempt: 2, status: 'succeeded', failure: null }))
            .rejects.toBeInstanceOf(ConflictException);
        expect(await harness.jobs.heartbeatJob(job.rid, 1)).toEqual({ action: 'continue' });
    });

    it("opens nothing when it's claimed: the runtime opens the job's outputs with its token, as the job's, and commits them before it finishes", async () => {
        const job = await scheduledJob();
        const { recipe, token } = await harness.forge.claimJob(job.rid, job.attempt);
        const [datasetRid] = Object.keys(Forge.Recipe.getDatasetOutputs(recipe)) as Dataset.Rid[];

        expect(await harness.openTransactions(datasetRid)).toBe(0);

        const api = harness.getRuntimeApi(token);
        const { transactions: [opened] } = await Catalog.API.Transaction.open(api, { openings: Forge.Recipe.getDatasetOutputs(recipe) });

        expect(opened.provenance).toEqual({ type: 'forge-job', buildRid: job.buildRid, jobRid: job.rid });

        await Catalog.API.Transaction.commit(api, { transactions: { [datasetRid]: opened.rid } });
        await harness.forge.finishJob(job.rid, { attempt: job.attempt, status: 'succeeded', failure: null });

        expect((await harness.catalog.get(user, { rid: datasetRid })).lastSequence).toBe(1);
    });

    it("refuses the runtime its outputs while one is still being written by an upload: 409, and none of them opened", async () => {
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'free', 'busy'], ['raw']);

        await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['free', 'busy'] }]);

        const { jobs } = await harness.build(user, [datasets.free]);
        const [job] = Object.values(jobs);

        const userApi = await harness.getApi(user, requireEnv('CATALOG_URL'));

        await Catalog.API.Transaction.open(userApi, { openings: { [datasets.busy]: { type: 'append', incrementalColumn: null } } });

        const { recipe, token } = await harness.forge.claimJob(job.rid, job.attempt);
        const opening = Catalog.API.Transaction.open(harness.getRuntimeApi(token), { openings: Forge.Recipe.getDatasetOutputs(recipe) });

        await expect(opening).rejects.toMatchObject({ response: { status: 409 } });
        expect(await harness.openTransactions(datasets.free)).toBe(0);
        expect(await harness.openTransactions(datasets.busy)).toBe(1);                    // the upload's, untouched
    });
});
