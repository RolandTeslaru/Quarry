import { Injectable } from '@nestjs/common';
import { CodeWorkspace, Forge, Images, Kubernetes, Kubes } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { StderrTailMiddleware, StdioApp } from '@quarry/platform-kernel/infra/stdio';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';
import { KeychainService } from '@quarry/platform-kernel/services/Keychain/keychain.service';
import { CatalogService } from '@quarry/catalog-microservice';
import { ForgeJobRunner, type ForgeJobOutcome } from '@quarry/forge-microservice';
import { KubesService } from '@quarry/kubes-microservice';
import { Env } from '../../domain/env';

import PythonTransforms = Images.PythonTransforms;

const CODE_WORKSPACE = Principal.SELF('code-workspace');

type CodeWorkspaceRuntimeConfig = Extract<Forge.Runtime.Config, { type: 'code-workspace' }>;


// A transform's Forge job, driven from here through execs into the Kubes job Forge created: the workspace cloned
// with the job's token and checked out at the recipe's commit, its locked environment, then the transform, given
// its inputs, outputs and credentials on stdin, as the job's token reaches them. It uploads its outputs' parts itself,
// asking here for each one's URL; they commit if it exits 0. Sources aren't given yet.
@Injectable()
export class ForgeJobRunnerService {

    constructor(
        private readonly kubes:    KubesService,
        private readonly identity: IdentityService,
        private readonly catalog:  CatalogService,
        private readonly keychain: KeychainService,
    ) {}



    @ForgeJobRunner('code-workspace')
    public async handle(claim: Forge.Job.Claim, kubesJob: Kubes.Job): Promise<ForgeJobOutcome> {

        const { recipe, token } = claim;
        const { workspaceRid, commit, transform, outputMapping } = recipe.runtimeConfig as CodeWorkspaceRuntimeConfig;

        const repository = CodeWorkspace.Git.getRepositoryUrl(Env.SESSION_SERVER_URL, workspaceRid);

        // ─── 1. Clone ──────────────────────────────────────────────────────────────────────────────────────────────
        // The workspace's repository, without checking anything out yet. The token goes to this exec only, as git's
        // header.
        await this.exec(kubesJob, 'Clone', {
            command: ['git', 'clone', '--quiet', '--no-checkout', repository, PythonTransforms.CODE],
            env:     {
                GIT_CONFIG_COUNT:   '1',
                GIT_CONFIG_KEY_0:   'http.extraHeader',
                GIT_CONFIG_VALUE_0: `Authorization: Bearer ${token}`,
            },
        });

        // ─── 2. Check out ──────────────────────────────────────────────────────────────────────────────────────────
        // The exact commit the recipe was published from.
        await this.exec(kubesJob, 'Check out', {
            command: ['git', '-C', PythonTransforms.CODE, 'checkout', '--quiet', '--detach', commit],
        });

        // ─── 3. Environment ────────────────────────────────────────────────────────────────────────────────────────
        // The image's own setup: the workspace's venv, then its lock installed.
        for (const command of PythonTransforms.Command.Setup)
            await this.exec(kubesJob, command.join(' '), { command });

        // ─── 4. Handoff ────────────────────────────────────────────────────────────────────────────────────────────
        // Everything from here acts as the job's token: its build's starter, scoped to the job.
        const principal = await this.identity.verifyUserToken(token);
        const handoff   = await this.getHandoff(claim, principal);

        // ─── 5. Run ────────────────────────────────────────────────────────────────────────────────────────────────
        // Its stdio served: its outputs through Catalog, their transactions committed if it exits 0; the end of what
        // it prints on stderr kept, for why it failed. All of it goes to the server's log too.
        const openings = Forge.Recipe.getDatasetOutputs(recipe);
        const stderr   = new StderrTailMiddleware();

        const stream = await this.kubes.job.stream(CODE_WORKSPACE, kubesJob, PythonTransforms.Command.Run);

        const app = new StdioApp(stream, [
            this.catalog.createDatasetsOutputMiddleware(principal, outputMapping, openings),
            stderr,
        ]);

        app.write(handoff);

        const exitCode = await app.listen();

        if (exitCode !== 0)
            return { status: 'failed', failure: { message: `${transform} exited with ${exitCode}:\n${stderr.tail}` } };

        return { status: 'succeeded', failure: null };
    }



    // What the transform is given: each input at the version pinned at the claim, and at the one the last job read if
    // it asks for it; each output's dataset; each credential revealed.
    private async getHandoff(claim: Forge.Job.Claim, principal: Principal.User): Promise<PythonTransforms.Handoff> {

        const { job, recipe, lastJob } = claim;
        const { transform, inputMapping, outputMapping, credentialMapping, lastRunParameters } =
            recipe.runtimeConfig as CodeWorkspaceRuntimeConfig;

        const inputs: PythonTransforms.Handoff.Request['inputs'] = {};

        for (const [parameter, datasetRid] of Object.entries(inputMapping)) {
            const lastRun = lastRunParameters.some(name => name === parameter)
                ? lastJob?.inputs?.[datasetRid]
                : undefined;

            inputs[parameter] = {
                rid:     datasetRid,
                version: await this.catalog.getSignedReadUrls(principal, datasetRid, job.inputs![datasetRid]),
                lastRun: lastRun === undefined
                    ? null
                    : await this.catalog.getSignedReadUrls(principal, datasetRid, lastRun),
            };
        }

        const credentials = await this.keychain.revealFromMap(principal, credentialMapping);

        return PythonTransforms.Handoff.create({
            jobRid:    job.rid,
            transform,
            inputs,
            outputs:   outputMapping,
            credentials,
            sources:   {},
        });
    }



    // One setup step, with the image's environment and the setup's timeout. A non-zero exit fails the job, with its
    // stderr.
    private async exec(kubesJob: Kubes.Job, name: string, request: Kubernetes.Exec.Request): Promise<void> {

        const result = await this.kubes.job.exec(CODE_WORKSPACE, kubesJob, {
            ...request,
            env:            { ...PythonTransforms.ENV, ...request.env },
            timeoutSeconds: PythonTransforms.SETUP_TIMEOUT_MINUTES * 60,
        });

        if (result.exitCode !== 0)
            throw new Error(`${name} failed: ${result.stderr}`);
    }
}
