import { Injectable } from '@nestjs/common';
import { DataConnection, Forge, Images, type Dataset, type Keychain, type Kubes } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { StderrTailMiddleware, StdioApp } from '@quarry/platform-kernel/infra/stdio';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';
import { CatalogService } from '@quarry/catalog-microservice';
import { RepositoryTemplate } from '@quarry/shared/server/repository-template';
import {
    ForgeJobRunner,
    ForgeJobSpec,
    type ForgeJobOutcome,
    type ForgeJobSpecAddition,
} from '@quarry/forge-microservice';
import { KubesService } from '@quarry/kubes-microservice';
import { DataConnectionService } from '../../data-connection.service';
import { ConnectorTemplate } from '../../domain/connector-template';

import PythonTransforms = Images.PythonTransforms;
import Sync = DataConnection.Sync;

const DATA_CONNECTION = Principal.SELF('data-connection');

type DataConnectionRuntimeConfig = Extract<Forge.Runtime.Config, { type: 'data-connection' }>;


// A sync's Forge job: its source's connector template, with the sync's file rendered in, written into the Kubes job
// Forge creates and its environment set up there (getJobSpec); then the sync's transform run with the source revealed,
// its dataset written through Catalog (handle). Both act as the job's token: its build's starter, scoped to the job.
@Injectable()
export class ForgeJobRunnerService {

    constructor(
        private readonly kubes:          KubesService,
        private readonly identity:       IdentityService,
        private readonly catalog:        CatalogService,
        private readonly dataConnection: DataConnectionService,
    ) {}



    @ForgeJobSpec('data-connection')
    public async getJobSpec(claim: Forge.Job.Claim): Promise<ForgeJobSpecAddition> {

        const { recipe, token } = claim;
        const { sourceRid, syncRid, syncConfig } = recipe.runtimeConfig as DataConnectionRuntimeConfig;

        const principal = await this.identity.verifyUserToken(token);
        const source    = await this.dataConnection.sources.require(principal, sourceRid);
        const template  = await ConnectorTemplate.load(source.definitionId);

        const [datasetRid] = Object.keys(Forge.Recipe.getDatasetOutputs(recipe));

        const files = {
            ...RepositoryTemplate.renderWorkspace(template, { SOURCE_RID: sourceRid }),
            ...RepositoryTemplate.renderInstance(template, {
                SYNC_SAFE_RID: Sync.getSafeRid(syncRid),
                SYNC_RID:      syncRid,
                OUTPUT_RID:    datasetRid,
                SYNC_CONFIG:   JSON.stringify(syncConfig),
            }),
        };

        return {
            files: PythonTransforms.getCodeFiles(files),
            setup: PythonTransforms.Command.Setup,
            env:   PythonTransforms.ENV,
        };
    }



    @ForgeJobRunner('data-connection')
    public async handle(claim: Forge.Job.Claim, kubesJob: Kubes.Job): Promise<ForgeJobOutcome> {

        const { job, recipe, token } = claim;
        const { sourceRid, syncRid } = recipe.runtimeConfig as DataConnectionRuntimeConfig;

        const principal = await this.identity.verifyUserToken(token);
        const openings  = Forge.Recipe.getDatasetOutputs(recipe);
        const transform = `connector.syncs.${Sync.getSafeRid(syncRid)}.sync`;

        const [datasetRid] = Object.keys(openings) as Dataset.Rid[];

        // ─── 1. Handoff ────────────────────────────────────────────────────────────────────────────────────────────
        // The sync's transform reads its source, revealed for this job only, and writes its dataset whole.
        const { source, credential } = await this.dataConnection.getJobConnection(principal, sourceRid);

        const handoff = PythonTransforms.Handoff.create({
            jobRid:      job.rid,
            transform,
            inputs:      {},
            outputs:     { out: datasetRid },
            credentials: {},
            sources:     {
                source: {
                    rid:        source.rid,
                    config:     source.config,
                    credential: source.credentialRid
                        ? { rid: source.credentialRid, values: credential as Keychain.Credential.Values }
                        : null,
                },
            },
        });

        // ─── 2. Run ────────────────────────────────────────────────────────────────────────────────────────────────
        // Its dataset through Catalog, committed if it exits 0; the end of what it prints on stderr kept, for why it
        // failed.
        const stderr = new StderrTailMiddleware();

        const stream = await this.kubes.job.stream(DATA_CONNECTION, kubesJob, PythonTransforms.Command.Run);

        const app = new StdioApp(stream, [
            this.catalog.createDatasetsOutputMiddleware(principal, { out: datasetRid }, openings),
            stderr,
        ]);

        app.write(handoff);

        const exitCode = await app.listen();

        if (exitCode !== 0)
            return { status: 'failed', failure: { message: `${transform} exited with ${exitCode}:\n${stderr.tail}` } };

        return { status: 'succeeded', failure: null };
    }
}
