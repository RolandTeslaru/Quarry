import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Catalog, Foundations } from '@quarry/shared/domain';
import { CatalogHelper } from '@quarry/shared/server/runtime/catalog-helper';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireEnv } from '@quarry/platform-kernel/db/table';
import { ForgeHarness, MAIN } from '../support/forge-fixtures';

/** What a build refuses before it locks anything, and the lock itself: all of a build's outputs, or none — Forge's own, apart from what a claimed job opens. */
describe('initializing a build', () => {

    let harness: ForgeHarness;
    let user: Principal.User;

    beforeAll(async () => {
        harness = await ForgeHarness.start();
        user = await harness.createUser();
    });

    afterAll(async () => {
        await harness.stop();
    });

    it('refuses a target nothing produces: 409', async () => {
        const { datasets } = await harness.createDatasets(user, ['lonely']);

        await expect(harness.build(user, [datasets.lonely])).rejects.toThrow(/Nothing builds/);
    });

    it('takes any resource as a target, and refuses one no recipe builds — a project, say — with the same 409', async () => {
        const { projectRid } = await harness.createDatasets(user, []);

        await expect(harness.buildTarget(user, { type: 'manual', resourceRids: [projectRid] })).rejects.toBeInstanceOf(ConflictException);
    });

    it('refuses a target its starter can\'t see: 404', async () => {
        const { datasets } = await harness.createDatasets(user, ['hidden'], ['hidden']);
        const stranger = await harness.createUser('member');

        await expect(harness.buildTarget(stranger, { type: 'manual', resourceRids: [datasets.hidden] })).rejects.toBeInstanceOf(NotFoundException);
    });

    it("refuses an input that has no data and isn't built here: 409", async () => {
        const { projectRid, datasets } = await harness.createDatasets(user, ['empty', 'out']);

        await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['empty'], outputs: ['out'] }]);

        await expect(harness.build(user, [datasets.out])).rejects.toThrow(/has no data yet/);
        expect(await harness.openTransactions(datasets.out)).toBe(0);
    });

    it('accepts an input with no data when this build writes it first', async () => {
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'mid', 'out'], ['raw']);

        await harness.publish(user, projectRid, datasets, [
            { name: 'A', inputs: ['raw'], outputs: ['mid'] },
            { name: 'B', inputs: ['mid'], outputs: ['out'] },
        ]);

        const { build } = await harness.build(user, [datasets.mid, datasets.out]);

        expect(Object.keys(build.plan.children)).toHaveLength(2);
        await harness.forge.cancelBuild(user, build.rid);
    });

    it('refuses recipes that read each other in a cycle: 409', async () => {
        const { projectRid, datasets } = await harness.createDatasets(user, ['a', 'b']);

        await harness.publish(user, projectRid, datasets, [
            { name: 'A', inputs: ['b'], outputs: ['a'] },
            { name: 'B', inputs: ['a'], outputs: ['b'] },
        ]);

        await expect(harness.build(user, [datasets.a, datasets.b])).rejects.toThrow(/cycle/);
        expect(await harness.openTransactions(datasets.a)).toBe(0);
    });

    it('refuses branches other than main for now: 400', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);

        await expect(harness.forge.initializeBuild(user, {
            branch: Foundations.Branch.parse('testing'), fallbackBranches: [], target: { type: 'manual', resourceRids: [datasets.a] },
            forceBuild: false, onJobFailure: 'cancel-descendants', retryCount: 0,
        })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('builds from a recipe on a fallback branch', async () => {
        const testing = Foundations.Branch.parse('testing');
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'out'], ['raw']);
        const recipes = await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['out'] }], testing);

        const created = await harness.forge.initializeBuild(user, {
            branch: MAIN, fallbackBranches: [testing], target: { type: 'manual', resourceRids: [datasets.out] },
            forceBuild: false, onJobFailure: 'cancel-descendants', retryCount: 0,
        });

        expect(Object.values(created.jobs)[0].recipeRid).toBe(recipes.A.rid);
        await harness.forge.cancelBuild(user, created.build.rid);
    });

    it('builds a target listed twice as one job', async () => {
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'out'], ['raw']);

        await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['out'] }]);

        const { build, jobs } = await harness.build(user, [datasets.out, datasets.out]);

        expect(Object.keys(jobs)).toHaveLength(1);
        await harness.forge.cancelBuild(user, build.rid);
    });

    it('refuses a trashed target: 404', async () => {
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'out'], ['raw']);

        await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['out'] }]);
        await harness.trash(user, datasets.out);

        await expect(harness.build(user, [datasets.out])).rejects.toBeInstanceOf(NotFoundException);
    });

    describe('locking the outputs', () => {

        it("locks every output of every job for the build, opens nothing before a job is claimed, and releases each job's on cancel", async () => {
            const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'a1', 'a2', 'b'], ['raw']);

            await harness.publish(user, projectRid, datasets, [
                { name: 'A', inputs: ['raw'], outputs: ['a1', 'a2'] },
                { name: 'B', inputs: ['a1'],  outputs: ['b'] },
            ]);

            const { build } = await harness.build(user, [datasets.a1, datasets.b]);

            expect(await harness.getOutputLocks(build.rid)).toEqual([datasets.a1, datasets.a2, datasets.b].sort());

            for (const name of ['a1', 'a2', 'b'])
                expect(await harness.openTransactions(datasets[name])).toBe(0);

            await harness.forge.cancelBuild(user, build.rid);

            expect(await harness.getOutputLocks(build.rid)).toEqual([]);
        });

        it('refuses an output another build will write — 409 naming it — and locks none of the others', async () => {
            const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'a', 'b'], ['raw']);

            await harness.publish(user, projectRid, datasets, [
                { name: 'A', inputs: ['raw'], outputs: ['a'] },
                { name: 'B', inputs: ['raw'], outputs: ['b'] },
            ]);
            await harness.build(user, [datasets.b]);

            const attempt = harness.build(user, [datasets.a, datasets.b]);

            await expect(attempt).rejects.toBeInstanceOf(ConflictException);
            await expect(attempt).rejects.toThrow(datasets.b);
            await expect(harness.build(user, [datasets.a])).resolves.toBeDefined();         // a wasn't left locked
        });

        it('refuses a second build of the same outputs while the first runs', async () => {
            const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'out'], ['raw']);

            await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['out'] }]);

            const first = await harness.build(user, [datasets.out]);

            await expect(harness.build(user, [datasets.out])).rejects.toBeInstanceOf(ConflictException);

            await harness.forge.cancelBuild(user, first.build.rid);
            await expect(harness.build(user, [datasets.out])).resolves.toBeDefined();
        });

        it("releases a job's outputs when it finishes, while the rest of its build runs", async () => {
            const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'a', 'b'], ['raw']);
            const recipes = await harness.publish(user, projectRid, datasets, [
                { name: 'A', inputs: ['raw'], outputs: ['a'] },
                { name: 'B', inputs: ['a'],   outputs: ['b'] },
            ]);

            const { build } = await harness.build(user, [datasets.a, datasets.b]);
            const { jobs } = await harness.jobsByRecipe(user, build.rid, recipes);

            await harness.run(jobs.A);

            expect(await harness.getOutputLocks(build.rid)).toEqual([datasets.b]);
            await expect(harness.buildTarget(user, { type: 'manual', resourceRids: [datasets.a] }, 'cancel-descendants', true)).resolves.toBeDefined();
        });

        it("lets an upload in until the job's runtime opens the output, and again once it committed", async () => {
            const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'out'], ['raw']);

            await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['out'] }]);

            const { jobs } = await harness.build(user, [datasets.out]);
            const [job] = Object.values(jobs);

            const userApi = await harness.getApi(user, requireEnv('CATALOG_URL'));
            const upload  = { openings: { [datasets.out]: { type: 'append' as const, incrementalColumn: null } } };

            // The build's lock keeps out other builds only.
            const { transactions: [opened] } = await Catalog.API.Transaction.open(userApi, upload);

            await Catalog.API.Transaction.abort(userApi, { transactions: { [datasets.out]: opened.rid } });

            const { recipe, token } = await harness.forge.claimJob(job.rid, job.attempt);
            const catalog = new CatalogHelper(harness.getRuntimeApi(token));

            await catalog.openTransactions(recipe);

            await expect(Catalog.API.Transaction.open(userApi, upload)).rejects.toMatchObject({ response: { status: 409 } });

            await catalog.commitTransactions();
            await harness.forge.finishJob(job.rid, { attempt: job.attempt, status: 'succeeded', failure: null });

            await expect(Catalog.API.Transaction.open(userApi, upload)).resolves.toMatchObject({ transactions: [{ datasetRid: datasets.out, status: 'open' }] });
        });
    });
});
