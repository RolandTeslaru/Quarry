import { Injectable } from '@nestjs/common';
import { type Dataset, type Forge, Holocron, type Kubes } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { StderrTailMiddleware, StdioApp } from '@quarry/platform-kernel/infra/stdio';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';
import { CatalogService } from '@quarry/catalog-microservice';
import { ForgeJobRunner, type ForgeJobOutcome } from '@quarry/forge-microservice';
import { KubesService } from '@quarry/kubes-microservice';
import { HolocronService } from '../holocron.service';

import GenerationJob = Holocron.GenerationJob;

const HOLOCRON = Principal.SELF('holocron');

type HolocronRuntimeConfig = Extract<Forge.Runtime.Config, { type: 'holocron' }>;


// A generation job: the object type's next generation opened here, loaded in the Kubes job Forge created by Quarry's
// own Python (GenerationJob), then committed here with the version it was loaded from, or aborted. All as the job's
// token: its build's starter (Holocron's account), scoped to the job.
@Injectable()
export class ForgeJobRunnerService {

    constructor(
        private readonly kubes:    KubesService,
        private readonly identity: IdentityService,
        private readonly catalog:  CatalogService,
        private readonly holocron: HolocronService,
    ) {}



    @ForgeJobRunner('holocron')
    public async handle(claim: Forge.Job.Claim, kubesJob: Kubes.Job): Promise<ForgeJobOutcome> {

        const { job, recipe, token } = claim;
        const { objectTypeRid, properties } = recipe.runtimeConfig as HolocronRuntimeConfig;

        const principal = await this.identity.verifyUserToken(token);

        // Its one input: the merged dataset, at the version pinned at the claim.
        const [[datasetRid, sequence]] = Object.entries(job.inputs!) as [Dataset.Rid, Dataset.Sequence][];

        const version = await this.catalog.getSignedReadUrls(principal, datasetRid, sequence);

        // ─── 1. Open ───────────────────────────────────────────────────────────────────────────────────────────────
        // The generation's empty table, a login that may only INSERT into it, and its lease.
        const connection = await this.holocron.objectType.openGeneration(principal, objectTypeRid);

        // ─── 2. Load ───────────────────────────────────────────────────────────────────────────────────────────────
        // The end of what it prints on stderr kept, for why it failed.
        const handoff: GenerationJob.Handoff = {
            files:      version.files.map(file => file.url),
            schema:     version.schema!,
            properties,
            connection,
        };

        const stderr = new StderrTailMiddleware();

        let exitCode: number;

        try {
            const stream = await this.kubes.job.stream(HOLOCRON, kubesJob, GenerationJob.COMMAND);
            const app    = new StdioApp(stream, [stderr]);

            app.write(handoff);

            exitCode = await app.listen();
        }
        catch (error) {
            await this.holocron.objectType.abortGeneration(principal, objectTypeRid, connection.lease);

            throw error;
        }

        if (exitCode !== 0) {
            await this.holocron.objectType.abortGeneration(principal, objectTypeRid, connection.lease);

            return {
                status:  'failed',
                failure: { message: `The generation exited with ${exitCode}:\n${stderr.tail}` },
            };
        }

        // ─── 3. Commit ─────────────────────────────────────────────────────────────────────────────────────────────
        // It goes live, loaded from that version.
        await this.holocron.objectType.commitGeneration(principal, objectTypeRid, {
            lease:  connection.lease,
            source: { datasetRid, sequence },
        });

        return { status: 'succeeded', failure: null };
    }
}
