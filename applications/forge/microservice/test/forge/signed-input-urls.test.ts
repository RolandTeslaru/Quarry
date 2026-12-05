import { decodeJwt } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Dataset, Forge } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ForgeHarness } from '../support/forge-fixtures';

/**
 * What a job's runner reads with: each input pinned to a version when the job is claimed, and the job's token,
 * scoped to its own resources. As it, Catalog hands out signed read URLs for exactly the pinned version's files —
 * and nothing outside the scope, whatever the job's user may read.
 */
describe('a job reading its inputs', () => {

    let harness: ForgeHarness;
    let admin: Principal.User;

    beforeAll(async () => {
        harness = await ForgeHarness.start();
        admin = await harness.createUser();
    });

    afterAll(async () => {
        await harness.stop();
    });

    /** A claimed job reading `raw` (one committed version) into `out`; `other` has data, but isn't the job's. */
    async function claimedJob() {
        const { projectRid, datasets } = await harness.createDatasets(admin, ['raw', 'out', 'other'], ['raw', 'other']);

        await harness.publish(admin, projectRid, datasets, [{ name: 'A', inputs: ['raw'], outputs: ['out'] }]);

        const { jobs } = await harness.build(admin, [datasets.out]);
        const claimed = (await harness.forge.claimJob(Object.values(jobs)[0].rid, 1))!;

        return { datasets, claimed, principal: await harness.getRuntimePrincipal(claimed.token) };
    }

    it('pins each input to its latest version when the job is claimed', async () => {
        const { datasets, claimed } = await claimedJob();

        expect(claimed.job.inputs).toEqual({ [datasets.raw]: 1 });
    });

    it("scopes the job's token to its own resources: its producer and inputs read, its outputs written", async () => {
        const { datasets, claimed } = await claimedJob();

        expect(decodeJwt(claimed.token).quarry_scope).toEqual({
            [claimed.recipe.producerRid]: 'read',
            [datasets.raw]:               'read',
            [datasets.out]:               'write',
        });
        expect(decodeJwt(claimed.token).quarry_scope).toEqual(Forge.Recipe.getJobScope(claimed.recipe));
    });

    it("hands the token a signed pass for each of the pinned version's files", async () => {
        const { datasets, claimed, principal } = await claimedJob();

        const input = await harness.catalog.datasets.getSignedReadUrls(principal, datasets.raw, claimed.job.inputs![datasets.raw]);

        expect(Object.keys(claimed.job.inputs!)).toEqual([datasets.raw]);
        expect(input).toMatchObject({ sequence: 1, files: [{ bytes: 4 }] });             // the harness's one-row CSV
        expect(input.files[0].url).toMatch(new RegExp(`/${datasets.raw}/.+/part-0\\.csv\\?.*X-Amz-Signature=`));
    });

    it('refuses the token a dataset outside its scope, though its user may read it: 404', async () => {
        const { datasets, principal } = await claimedJob();

        await expect(harness.catalog.datasets.getSignedReadUrls(principal, datasets.other, Dataset.Sequence.parse(1)))
            .rejects.toMatchObject({ status: 404 });
    });
});
