import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { Forge, Holocron, type Kubes, type Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { StderrTailMiddleware, StdioApp } from '@quarry/platform-kernel/infra/stdio';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { DatasetService } from '@quarry/datasets-microservice';
import { ForgeJobRunner, type ForgeJobOutcome, ForgeService } from '@quarry/forge-microservice';
import { KubesService } from '@quarry/kubes-microservice';
import { OntologySemanticService } from '@quarry/ontology-semantic-microservice';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { PipelineService } from '../pipeline/pipeline.service';

import GenerationJob = Holocron.GenerationJob;

const HOLOCRON = Principal.SELF('holocron');

@Injectable()
export class ForgeJobRunnerService {

    public constructor(
        private readonly kubes:      KubesService,
        private readonly datasets:   DatasetService,
        private readonly forge:      ForgeService,
        private readonly gatekeeper: GatekeeperService,
        private readonly semantic:   OntologySemanticService,
        private readonly storage:    OntologyStorageService,
        private readonly pipeline:   PipelineService,
    ) {}



    @ForgeJobRunner('holocron')
    public async handle(
        claim:     Forge.Job.Claim,
        principal: Principal.User,
        kubesJob:  Kubes.Job,
    ): Promise<ForgeJobOutcome> {

        const { job, recipe }     = claim;
        const { via, provenance } = principal;

        if (via !== 'forge-job' || provenance?.type !== 'forge-job')
            throw new ForbiddenException('Only a running job builds an index');

        const { objectTypeRid, properties } = recipe.runtimeConfig as Forge.Runtime.Config.Holocron;

        // Forge pins the merged dataset version when it claims the job.
        const [[datasetRid, sequence]] = Object.entries(job.inputs!);

        const version = await this.datasets.getSignedReadUrls(principal, datasetRid, sequence);

        // ─── 1. Open ─────────────────────────────────────────────────────────────────────────────────────────────────

        await this.gatekeeper.assert(principal, 'write', objectTypeRid);

        const { objectType } = await this.semantic.objectTypes.get(principal, objectTypeRid, {
            includeMappingHealth: false,
        });

        // Storage calls this while holding the generation lock.
        const assertReplaceable = async (open: Ontology.Generation.Meta) => {

            if (open.jobRid === provenance.jobRid)
                return;

            const opener = await this.forge.jobs.get(HOLOCRON, open.jobRid);

            if (Forge.Job.UNFINISHED.includes(opener.status)) {
                throw new ConflictException(
                    `Generation ${open.generation} of ${objectTypeRid} is still being built by ${opener.rid}`,
                );
            }
        };

        const connection = await this.storage.generations.open(objectType, provenance.jobRid, assertReplaceable);

        // ─── 2. Load ─────────────────────────────────────────────────────────────────────────────────────────────────

        const handoff: GenerationJob.Handoff = {
            files:      version.files.map(file => file.url),
            schema:     version.schema!,
            properties,
            connection,
        };

        const stderr = new StderrTailMiddleware();

        let exitCode: number | undefined;

        try {
            const stream = await this.kubes.jobs.stream(HOLOCRON, kubesJob, GenerationJob.COMMAND);
            const app    = new StdioApp(stream, [stderr]);

            app.write(handoff);

            exitCode = await app.listen();
        }
        finally {
            if (exitCode !== 0) {
                await this.gatekeeper.assert(principal, 'write', objectTypeRid, { allowTrashed: true });
                await this.storage.generations.abort(objectTypeRid, connection.lease);
            }
        }

        if (exitCode !== 0) {
            return {
                status:  'failed',
                failure: {
                    message: `The generation exited with ${exitCode}:\n${stderr.tail}`,
                },
            };
        }

        // ─── 3. Commit ───────────────────────────────────────────────────────────────────────────────────────────────

        // Permissions and the definition may have changed while the pod was loading.
        await this.gatekeeper.assert(principal, 'write', objectTypeRid);

        const { objectType: currentObjectType } = await this.semantic.objectTypes.get(principal, objectTypeRid, {
            includeMappingHealth: false,
        });

        const lookupColumns = await this.semantic.linkTypes.getKeyProperties(HOLOCRON, objectTypeRid);

        const source = {
            datasetRid,
            sequence,
        };

        await this.storage.generations.commit(currentObjectType, connection.lease, source, lookupColumns);

        await this.pipeline.setIndexed(objectTypeRid);

        return {
            status:  'succeeded',
            failure: null,
        };
    }
}
