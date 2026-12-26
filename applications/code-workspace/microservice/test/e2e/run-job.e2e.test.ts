import { format } from 'node:util';
import { Module } from '@nestjs/common';
import { isAxiosError, type AxiosInstance } from 'axios';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CodeWorkspace, Dataset, Forge } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { KernelModule } from '@quarry/platform-kernel/kernel.module';
import { ForgeService, RunJobModule, type PublishedRecipe } from '@quarry/forge-microservice';
import { CodeWorkspaceModule } from '@quarry/code-workspace-microservice/code-workspace.module';
import { CodeWorkspaceHarness, MAIN, createWorkspace } from '../support/code-workspace-fixtures';

// Code Workspaces reads where a job's pod clones from when it loads: the test server's port, fixed and set first.
const { SERVER_PORT } = vi.hoisted(() => {
    const SERVER_PORT = 4799;

    process.env.CODE_WORKSPACE_SESSION_SERVER_URL = `http://host.docker.internal:${SERVER_PORT}`;

    return { SERVER_PORT };
});

/** How long a build gets to finish (a pod per job). */
const BUILD_DONE_MS = 60_000;

/** Code Workspaces on the platform, and Forge running its jobs (RunJobModule), as the server runs them. */
@Module({ imports: [KernelModule, CodeWorkspaceModule, RunJobModule] })
class RunJobTestModule {}

/**
 * The transform behind the harness's recipe `A` — `pkg.A.A` — its parameters named after the datasets it
 * reads and writes, as the harness's recipes map them. Unless told otherwise, it writes one row to each output
 * without reading its inputs (the harness's versions have no real files).
 */
function transformFile(name: string, inputs: string[], outputs: string[], lines?: string[]): string {
    const parameters = [...inputs, ...outputs];
    const body = lines ?? outputs.map((output) => `${output}.write_table(pl.DataFrame({"n": [1]}))`);
    const declared = [
        ...inputs.map((input) => `${input}=Input("/Test/${input}")`),
        ...outputs.map((output) => `${output}=Output("/Test/${output}")`),
    ];

    return `import polars as pl
from quarry.transforms import Input, Output, transform


@transform.using(${declared.join(', ')})
def ${name}(${parameters.join(', ')}):
    ${body.join('\n    ')}
`;
}

/**
 * A workspace whose commit defines the transforms the tests build: a diamond (A → B, C → D), F beside A,
 * R, which copies its input, and a chain W → X that reads real data. No dependencies, so its lock is this short.
 */
const WORKSPACE_FILES = {
    'pyproject.toml': `[project]
name = "pkg"
version = "0.1.0"
requires-python = ">=3.12"
dependencies = []

[tool.uv]
package = false
`,
    'uv.lock': `version = 1
revision = 3
requires-python = ">=3.12"

[[package]]
name = "pkg"
version = "0.1.0"
source = { virtual = "." }
`,
    'src/pkg/__init__.py': '',
    'src/pkg/pipeline.py': `from quarry.transforms import Pipeline

from pkg.A import A
from pkg.B import B
from pkg.C import C
from pkg.D import D
from pkg.F import F
from pkg.R import R
from pkg.W import W
from pkg.X import X

pipeline = Pipeline()
pipeline.add_transforms(A, B, C, D, F, R, W, X)
`,
    'src/pkg/A.py': transformFile('A', ['raw'], ['a']),
    'src/pkg/B.py': transformFile('B', ['a'], ['b']),
    'src/pkg/C.py': transformFile('C', ['a'], ['c']),
    'src/pkg/D.py': transformFile('D', ['b', 'c'], ['d']),
    'src/pkg/F.py': transformFile('F', ['raw'], ['f']),
    'src/pkg/R.py': transformFile('R', ['raw'], ['r'], [
        'r.write_table(raw.polars(lazy=True))',
    ]),
    'src/pkg/W.py': transformFile('W', ['raw'], ['w'], [
        'w.write_table(raw.polars(lazy=True).filter(pl.col("amount") > 10))',
    ]),
    'src/pkg/X.py': transformFile('X', ['w'], ['x'], [
        'x.write_table(w.polars(lazy=True))',
    ]),
};

/** A recipe to publish, by dataset name: what it reads, what it writes. */
interface RecipeShape {
    readonly name:    string;
    readonly inputs:  string[];
    readonly outputs: string[];
}

/**
 * End to end: Code Workspaces, Catalog and Forge on the harness's server, with RunJobProcessor taking jobs from Redis
 * and handing each Kubes job to Code Workspaces' runner — its pod clones through that server, reads and writes
 * storage by signed URLs, asking the runner for each part's. Nothing played by the test. What the server logs is
 * collected.
 */
describe('builds run in Kubes jobs', () => {

    let log = '';
    let harness: CodeWorkspaceHarness;
    let user: Principal.User;
    let forge: AxiosInstance;
    let code: { workspaceRid: CodeWorkspace.Rid; commit: CodeWorkspace.Git.Commit };

    beforeAll(async () => {
        for (const method of ['log', 'warn', 'error'] as const)
            vi.spyOn(console, method).mockImplementation((...args: unknown[]) => { log += `${format(...args)}\n`; });

        harness = await CodeWorkspaceHarness.start(RunJobTestModule, SERVER_PORT);
        user = await harness.createUser();
        forge = await harness.getApi(user);

        const workspace = await createWorkspace(harness, user, WORKSPACE_FILES);

        code = {
            workspaceRid: workspace.rid,
            commit:       workspace.heads[MAIN],
        };
    }, 90_000);

    afterAll(async () => {
        await harness?.stop();
        vi.restoreAllMocks();
    });

    /** Publishes the recipes, producer = the workspace, through ForgeService. Recipe `A` runs transform `pkg.A.A` at the workspace's commit. */
    async function publish(datasets: Record<string, Dataset.Rid>, shapes: RecipeShape[]): Promise<Record<string, Forge.Recipe>> {
        const recipes: PublishedRecipe[] = [];

        for (const shape of shapes) {
            const inputs: Record<string, Dataset.Rid> = {};
            const outputs: Record<string, Dataset.Rid> = {};

            for (const name of shape.inputs)
                inputs[name] = datasets[name];

            for (const name of shape.outputs)
                outputs[name] = datasets[name];

            recipes.push({
                runtimeConfig:     Forge.Runtime.Config.Schema.parse({ type: 'code-workspace', ...code, transform: `pkg.${shape.name}.${shape.name}`, inputMapping: inputs, outputMapping: outputs }),
                inputs:  Object.fromEntries(Object.values(inputs).map((datasetRid) => [datasetRid, { kind: 'dataset' as const, gatekeeperAction: 'read' as const }])),
                outputs: Object.fromEntries(Object.values(outputs).map((datasetRid) => [datasetRid, { kind: 'dataset' as const, transaction: { type: 'snapshot' as const } }])),
                compute:           { cpuCores: 1, memoryGb: 4 },
            });
        }

        const published = await harness.get(ForgeService).recipes.publish(user, code.workspaceRid, MAIN, recipes);
        const byName: Record<string, Forge.Recipe> = {};

        for (const [index, shape] of shapes.entries())
            byName[shape.name] = published[index];

        return byName;
    }

    /** The build's jobs now, by the name of the recipe each runs. */
    async function jobsByRecipe(buildRid: Forge.Build.Rid, recipes: Record<string, Forge.Recipe>): Promise<{ build: Forge.Build; jobs: Record<string, Forge.Job> }> {
        const found = await Forge.API.Build.get(forge, buildRid);
        const jobs: Record<string, Forge.Job> = {};

        for (const [name, recipe] of Object.entries(recipes))
            for (const job of Object.values(found.jobs))
                if (job.recipeRid === recipe.rid)
                    jobs[name] = job;

        return { build: found.build, jobs };
    }

    async function finished(buildRid: Forge.Build.Rid): Promise<Forge.API.Build.Get.Response> {
        let found = await Forge.API.Build.get(forge, buildRid);

        await waitFor(async () => {
            found = await Forge.API.Build.get(forge, buildRid);

            return found.build.status !== 'running';
        }, BUILD_DONE_MS, () => `the build didn't finish:\n${log}`);

        return found;
    }

    it('runs a one-job build to the end', async () => {
        const { datasets } = await harness.createDatasets(user, ['raw', 'a'], ['raw']);

        await publish(datasets, [{ name: 'A', inputs: ['raw'], outputs: ['a'] }]);

        const { build } = await harness.build(user, [datasets.a]);
        const done = await finished(build.rid);
        const [job] = Object.values(done.jobs);

        expect(done.build.status).toBe('succeeded');
        expect(job.status).toBe('succeeded');
        expect(job.startedAt).not.toBeNull();
        expect(log).toContain(`Picked up ${job.rid}`);

        // Cloned, installed, found and called at the commit; its one row uploaded and committed.
        expect(await Dataset.API.getColumnStats(await harness.getApi(user), datasets.a)).toMatchObject({ sequence: 1, rowCount: 1 });
    });

    it('reads its input from storage, by signed URLs', async () => {
        const { datasets } = await harness.createDatasets(user, ['raw', 'r'], []);

        await Dataset.API.upload(await harness.getApi(user), datasets.raw, { mode: 'snapshot' },
            new Blob(['id,amount\n1,10\n2,20\n3,30\n']), 'orders.csv');
        await publish(datasets, [{ name: 'R', inputs: ['raw'], outputs: ['r'] }]);

        const { build } = await harness.build(user, [datasets.r]);
        const done = await finished(build.rid);

        expect(done.build.status).toBe('succeeded');
        expect(await Dataset.API.getColumnStats(await harness.getApi(user), datasets.r)).toMatchObject({ sequence: 1, rowCount: 3 });
    });

    it("writes its outputs as new versions, which the next job in the build reads", async () => {
        const { datasets } = await harness.createDatasets(user, ['raw', 'w', 'x'], []);

        await Dataset.API.upload(await harness.getApi(user), datasets.raw, { mode: 'snapshot' },
            new Blob(['id,amount\n1,10\n2,20\n3,30\n']), 'orders.csv');
        await publish(datasets, [
            { name: 'W', inputs: ['raw'], outputs: ['w'] },
            { name: 'X', inputs: ['w'],   outputs: ['x'] },
        ]);

        const { build } = await harness.build(user, [datasets.w, datasets.x]);
        const done = await finished(build.rid);

        expect(done.build.status).toBe('succeeded');

        // W kept amount > 10: 2 of 3; X read them.
        const api = await harness.getApi(user);
        const w   = await Dataset.API.getColumnStats(api, datasets.w);
        const x   = await Dataset.API.getColumnStats(api, datasets.x);

        expect(w).toMatchObject({ sequence: 1, rowCount: 2 });
        expect(x).toMatchObject({ sequence: 1, rowCount: 2 });

        const version = await harness.version(user, datasets.w);

        expect(version.schema?.columns.map((column) => column.name)).toEqual(['id', 'amount']);
    });

    it("fails the job when the commit doesn't have its transform", async () => {
        const { datasets } = await harness.createDatasets(user, ['raw', 'e'], ['raw']);

        await publish(datasets, [{ name: 'E', inputs: ['raw'], outputs: ['e'] }]);

        const { build } = await harness.build(user, [datasets.e]);
        const done = await finished(build.rid);
        const [job] = Object.values(done.jobs);

        expect(done.build.status).toBe('failed');
        expect(job.failure?.message).toMatch(/^pkg\.E\.E exited with 1:\n/);
        expect(job.failure?.message).toContain('No transform named pkg.E.E at this commit');      // the end of its stderr
    });

    it('runs a diamond in dependency order', async () => {
        const { datasets } = await harness.createDatasets(user, ['raw', 'a', 'b', 'c', 'd'], ['raw']);
        const recipes = await publish(datasets, [
            { name: 'A', inputs: ['raw'],    outputs: ['a'] },
            { name: 'B', inputs: ['a'],      outputs: ['b'] },
            { name: 'C', inputs: ['a'],      outputs: ['c'] },
            { name: 'D', inputs: ['b', 'c'], outputs: ['d'] },
        ]);

        const { build } = await harness.build(user, [datasets.a, datasets.b, datasets.c, datasets.d]);

        await finished(build.rid);

        const { build: after, jobs } = await jobsByRecipe(build.rid, recipes);
        const startedAt = (name: string) => jobs[name].startedAt?.getTime() ?? Infinity;
        const finishedAt = (name: string) => jobs[name].finishedAt?.getTime() ?? Infinity;

        expect(after.status).toBe('succeeded');
        expect(startedAt('B')).toBeGreaterThanOrEqual(finishedAt('A'));
        expect(startedAt('C')).toBeGreaterThanOrEqual(finishedAt('A'));
        expect(startedAt('D')).toBeGreaterThanOrEqual(Math.max(finishedAt('B'), finishedAt('C')));
    });

    it('cancels cleanly against running jobs — or loses the race to a build that finished first', async () => {
        const { datasets } = await harness.createDatasets(user, ['raw', 'a', 'f'], ['raw']);
        const recipes = await publish(datasets, [
            { name: 'A', inputs: ['raw'], outputs: ['a'] },
            { name: 'F', inputs: ['raw'], outputs: ['f'] },
        ]);

        const { build } = await harness.build(user, [datasets.a, datasets.f]);
        const outcome = await Forge.API.Build.cancel(forge, build.rid).then(() => 'canceled', (error: unknown) => getRefusal(error).message);

        // Give the runner time to try to finish whatever it had claimed.
        await new Promise((resolve) => setTimeout(resolve, 1_000));

        const { build: after, jobs } = await jobsByRecipe(build.rid, recipes);

        if (outcome === 'canceled') {
            // Canceled jobs stay canceled: a late finish is refused, so none turned succeeded afterwards.
            expect(after.status).toBe('canceled');
            expect(Object.values(jobs).every((job) => job.status === 'canceled' || (job.status === 'succeeded' && job.finishedAt))).toBe(true);
            expect(Object.values(jobs).some((job) => job.status === 'running')).toBe(false);
        }
        else {
            expect(outcome).toMatch(/finished meanwhile|Build is succeeded/);
            expect(after.status).toBe('succeeded');
        }

        // A canceled job's transform was stopped before it committed: what it opened was aborted, or lapses.
        for (const job of Object.values(jobs))
            if (job.status === 'canceled')
                expect(await harness.getJobTransactionStatuses(job.rid)).not.toContain('committed');
    });

    it('drops the outcome of a job canceled while it ran (finishing it returns null)', async () => {
        const { datasets } = await harness.createDatasets(user, ['raw', 'a'], ['raw']);

        await publish(datasets, [{ name: 'A', inputs: ['raw'], outputs: ['a'] }]);

        // Claimed as the runner would, canceled, then finished.
        const { build, jobs } = await harness.build(user, [datasets.a]);
        const [job] = Object.values(jobs);

        await harness.claimJob(job);        // null if the runner took it first
        await Forge.API.Build.cancel(forge, build.rid).catch(() => undefined);

        const finished = await harness.get(ForgeService).finishJob(job.rid, { attempt: 1, status: 'succeeded', failure: null });
        const { job: after } = await Forge.API.Job.get(forge, job.rid);

        if (after.status === 'canceled')
            expect(finished).toBeNull();
    });
});

/** Polls until the condition holds, or fails with `describe()` after `timeoutMs`. */
async function waitFor(condition: () => boolean | Promise<boolean>, timeoutMs: number, describe: () => string): Promise<void> {
    const deadline = Date.now() + timeoutMs;

    while (!(await condition())) {
        if (Date.now() > deadline)
            throw new Error(describe());

        await new Promise((resolve) => setTimeout(resolve, 100));
    }
}

/** A refusal over HTTP, as the service said it: its message. */
function getRefusal(error: unknown): { message: string } {
    if (isAxiosError<{ message?: string }>(error) && error.response?.data?.message)
        return { message: error.response.data.message };

    throw error;
}
