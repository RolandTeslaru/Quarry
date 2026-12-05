import { BadRequestException, ConflictException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Foundations } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ForgeHarness, MAIN } from '../support/forge-fixtures';

/**
 * Publishing recipes: one producer per dataset per branch, a publish replaces
 * the producer's pointers on that branch, and history stays.
 */
describe('publishing recipes', () => {

    let harness: ForgeHarness;
    let user: Principal.User;

    beforeAll(async () => {
        harness = await ForgeHarness.start();
        user = await harness.createUser();
    });

    afterAll(async () => {
        await harness.stop();
    });

    it('points each output at the recipe that writes it', async () => {
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'a', 'b']);
        const recipes = await harness.publish(user, projectRid, datasets, [
            { name: 'A', inputs: ['raw'], outputs: ['a', 'b'] },
        ]);

        expect(recipes.A.inputs).toEqual({ [datasets.raw]: { kind: 'dataset', gatekeeperAction: 'read' } });
        expect(Object.keys(recipes.A.outputs).sort()).toEqual([datasets.a, datasets.b].sort());
        expect(recipes.A.publishedBy).toBe(user.userRid);

        for (const output of ['a', 'b'])
            expect((await harness.recipes.forResource.get(user, datasets[output], [MAIN]))?.rid).toBe(recipes.A.rid);

        expect(await harness.recipes.forResource.get(user, datasets.raw, [MAIN])).toBeNull();     // read, not produced
    });

    it('moves the pointers to the new recipe on republish', async () => {
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'a']);
        const first = await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['a'] }]);
        const second = await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['a'] }]);

        expect(second.A.rid).not.toBe(first.A.rid);
        expect((await harness.recipes.forResource.get(user, datasets.a, [MAIN]))?.rid).toBe(second.A.rid);
    });

    it('drops the pointer of an output the producer no longer declares — the dataset stays', async () => {
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'a', 'b']);

        await harness.publish(user, projectRid, datasets, [
            { name: 'A', inputs: ['raw'], outputs: ['a'] },
            { name: 'B', inputs: ['raw'], outputs: ['b'] },
        ]);
        await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['a'] }]);

        expect(await harness.recipes.forResource.get(user, datasets.b, [MAIN])).toBeNull();
        expect(await harness.recipes.forResource.get(user, datasets.a, [MAIN])).not.toBeNull();
        await expect(harness.catalog.datasets.get(user, datasets.b)).resolves.toMatchObject({ rid: datasets.b });
    });

    it('an empty publish drops every pointer the producer had on the branch', async () => {
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'a']);

        await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['a'] }]);
        await harness.publish(user, projectRid, datasets, []);

        expect(await harness.recipes.forResource.get(user, datasets.a, [MAIN])).toBeNull();
    });

    it('refuses two recipes writing the same dataset in one publish: 400', async () => {
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'a']);

        await expect(harness.publish(user, projectRid, datasets, [
            { name: 'A', inputs: ['raw'], outputs: ['a'] },
            { name: 'B', inputs: ['raw'], outputs: ['a'] },
        ])).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses a dataset another producer already produces: 409, naming it — and changes nothing', async () => {
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'a']);
        const { projectRid: otherProducer } = await harness.createDatasets(user, []);
        const owner = await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['a'] }]);

        const attempt = harness.publish(user, otherProducer, datasets, [{ name: 'X', inputs: ['raw'], outputs: ['a'] }]);

        await expect(attempt).rejects.toBeInstanceOf(ConflictException);
        await expect(attempt).rejects.toThrow(projectRid);
        expect((await harness.recipes.forResource.get(user, datasets.a, [MAIN]))?.rid).toBe(owner.A.rid);
    });

    it('keeps branches apart: a recipe on testing is current there only', async () => {
        const testing = Foundations.Branch.parse('testing');
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'a']);
        const onMain = await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['a'] }]);
        const onTesting = await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['a'] }], testing);

        expect((await harness.recipes.forResource.get(user, datasets.a, [MAIN]))?.rid).toBe(onMain.A.rid);
        expect((await harness.recipes.forResource.get(user, datasets.a, [testing]))?.rid).toBe(onTesting.A.rid);
    });

    it('finds the recipe on the first branch that has one', async () => {
        const testing = Foundations.Branch.parse('testing');
        const feature = Foundations.Branch.parse('feature/x');
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'a']);
        const onTesting = await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['a'] }], testing);

        expect((await harness.recipes.forResource.get(user, datasets.a, [feature, testing, MAIN]))?.rid).toBe(onTesting.A.rid);
        expect(await harness.recipes.forResource.get(user, datasets.a, [feature])).toBeNull();
    });

    it('reads many datasets\' recipes at once, each on the first branch with one — one nothing builds left out', async () => {
        const testing = Foundations.Branch.parse('testing');
        const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'a', 'b']);
        const onMain = await harness.publish(user, projectRid, datasets, [
            { name: 'A', inputs: ['raw'], outputs: ['a'] },
            { name: 'B', inputs: ['a'],   outputs: ['b'] },
        ]);
        const onTesting = await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['a'] }], testing);

        const recipes = await harness.recipes.forResource.getMany(user, [datasets.raw, datasets.a, datasets.b], [testing, MAIN]);

        expect(Object.keys(recipes).sort()).toEqual([datasets.a, datasets.b].sort());
        expect(recipes[datasets.a]).toEqual(onTesting.A);
        expect(recipes[datasets.b]).toEqual(onMain.B);
    });

    describe('removing a publisher', () => {

        const PURGE = Principal.SELF('test.purge');

        it("takes a trashed producer's recipes down on every branch, with its lineage; its recipes stay", async () => {
            const testing = Foundations.Branch.parse('testing');
            const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'a', 'b']);

            await harness.publish(user, projectRid, datasets, [
                { name: 'A', inputs: ['raw'], outputs: ['a'] },
                { name: 'B', inputs: [],      outputs: ['b'] },
            ]);
            await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['a'] }], testing);

            await harness.trash(user, projectRid);
            await harness.recipes.removePublisher(PURGE, projectRid);

            expect(await harness.countRows('forge.current_recipe', 'resource_rid', datasets.a)).toBe(0);
            expect(await harness.countRows('forge.current_recipe', 'resource_rid', datasets.b)).toBe(0);
            expect(await harness.getLineage(projectRid)).toEqual([]);
            expect(await harness.getLineage(projectRid, testing)).toEqual([]);
            expect(await harness.countRows('forge.recipe', 'producer_rid', projectRid)).toBe(3);
        });

        it('leaves other producers alone, and runs again without failing', async () => {
            const { projectRid, datasets } = await harness.createDatasets(user, ['raw', 'a']);
            const other = await harness.createDatasets(user, ['raw', 'a']);

            await harness.publish(user, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['a'] }]);
            await harness.publish(user, other.projectRid, other.datasets, [{ name: 'A', inputs: ['raw'], outputs: ['a'] }]);

            await harness.recipes.removePublisher(PURGE, projectRid);
            await harness.recipes.removePublisher(PURGE, projectRid);

            expect(await harness.countRows('forge.current_recipe', 'resource_rid', datasets.a)).toBe(0);
            expect(await harness.countRows('forge.current_recipe', 'resource_rid', other.datasets.a)).toBe(1);
            expect(await harness.getLineage(other.projectRid)).toHaveLength(1);
        });
    });
});
