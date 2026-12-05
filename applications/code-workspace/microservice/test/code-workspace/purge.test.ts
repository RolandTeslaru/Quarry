import { promises as fs } from 'node:fs';
import { ConflictException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CodeWorkspace, Library } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { TrashService } from '@quarry/platform-kernel/services/Library/services/trash/trash.service';
import { CIService } from '@quarry/code-workspace-microservice/services/ci/ci.service';
import { GitRepos } from '@quarry/code-workspace-microservice/services/git/git-repos';
import { CodeWorkspaceHarness, QUARRY_CI, createWorkspace } from '../support/code-workspace-fixtures';

import Outcome = CodeWorkspace.CI.Check.Run.Outcome;

/**
 * A trashed workspace purged: its IDE sessions, its repository and its recipes, then its row and its check runs'.
 * The datasets its transforms wrote stay, with nothing computing them; its Library row stays, the tombstone.
 */
describe('purging a workspace', () => {

    let harness: CodeWorkspaceHarness;
    let checks: CIService;
    let admin: Principal.User;

    beforeAll(async () => {
        harness = await CodeWorkspaceHarness.start();
        checks = harness.get(CIService);
        admin = await harness.createUser();
    });

    afterAll(async () => {
        await harness.stop();
    });



    async function getPath(rid: Library.Resource.Rid): Promise<string> {
        return Library.Resource.getPath(await harness.library.path(admin, rid));
    }

    // A workspace whose check run, taken by a worker, is waiting for its finish.
    async function startedRun() {
        const workspace = await createWorkspace(harness, admin, { 'quarry-ci.yml': QUARRY_CI });
        const { queued } = await checks.queueChecksForMovedHeads(admin, workspace.rid, workspace.heads);

        await checks.take(queued[0].rid);

        return { workspace, run: queued[0] };
    }

    async function exists(path: string): Promise<boolean> {
        return fs.access(path).then(() => true, () => false);
    }



    it('takes down its recipes, deletes its repository, its row and its check runs, and keeps its datasets', async () => {
        const { datasets } = await harness.createDatasets(admin, ['raw', 'clean'], ['raw']);
        const { workspace, run } = await startedRun();

        await checks.finish(run.rid, Outcome.parse({
            status:   'succeeded',
            manifest: { transforms: [{
                name:              'sales.datasets.orders.clean',
                inputs:            { raw: await getPath(datasets.raw) },
                outputs:           { out: await getPath(datasets.clean) },
                credentials:       {},
                sources:           {},
                resources:         { cpuCores: 1, memoryGb: 4 },
                lastRunParameters: [],
            }] },
        }));

        expect(await harness.getCurrentRecipe(admin, datasets.clean)).not.toBeNull();

        await harness.trash(admin, workspace.rid);
        await harness.get(TrashService).purge(admin, workspace.rid);

        expect(await harness.getCurrentRecipe(admin, datasets.clean)).toBeNull();
        await expect(harness.library.get(admin, datasets.clean)).resolves.toMatchObject({ rid: datasets.clean });

        expect(await exists(harness.get(GitRepos).getPath(workspace.rid))).toBe(false);
        expect(await harness.countRows('code_workspace.workspace', 'rid', workspace.rid)).toBe(0);
        expect(await harness.countRows('code_workspace.check_run', 'workspace_rid', workspace.rid)).toBe(0);
        expect(await harness.countRows('library.lineage_edge', 'declared_by_rid', workspace.rid)).toBe(0);
        expect(await harness.countRows('library.resource', 'rid', workspace.rid)).toBe(1);
    });

    it("stops a check running meanwhile: its worker's finish is refused, as a canceled run's is", async () => {
        const { workspace, run } = await startedRun();

        await harness.trash(admin, workspace.rid);
        await harness.get(TrashService).purge(admin, workspace.rid);

        await expect(checks.finish(run.rid, Outcome.parse({ status: 'succeeded', manifest: { transforms: [] } })))
            .rejects.toBeInstanceOf(ConflictException);
    });

    it('runs again without failing: a crash is finished by rerunning it', async () => {
        const workspace = await createWorkspace(harness, admin);

        await harness.trash(admin, workspace.rid);

        await harness.get(TrashService).runPurgeHandler(workspace.rid);
        await harness.get(TrashService).runPurgeHandler(workspace.rid);

        expect(await harness.countRows('code_workspace.workspace', 'rid', workspace.rid)).toBe(0);
    });
});
