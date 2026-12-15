import { Module } from '@nestjs/common';
import { Dataset, Forge, Foundations, Kubes, type Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { KernelModule } from '@quarry/platform-kernel/kernel.module';
import { ResourceHarness } from '@quarry/platform-kernel/testing/resource-harness';
import { startTestServer } from '@quarry/platform-kernel/testing/test-server';
import { OntologySemanticService } from '@quarry/ontology-semantic-microservice';
import { HolocronModule } from '@quarry/holocron-microservice';

@Module({ imports: [KernelModule, HolocronModule] })
class HolocronTestModule {}



export class HolocronHarness extends ResourceHarness {

    public readonly objectTypes = this.get(OntologySemanticService).objectTypes;



    public static async start(): Promise<HolocronHarness> {
        return new HolocronHarness(await startTestServer(HolocronTestModule));
    }
}



export function generationJob(user: Principal.User, objectType: Ontology.ObjectType) {

    const jobRid     = Forge.Job.createRid();
    const recipeRid  = Forge.Recipe.createRid();
    const buildRid   = Forge.Build.createRid();
    const datasetRid = objectType.backingDatasetRid;

    const principal: Principal.User = {
        ...user,
        via: 'forge-job',
        provenance: {
            type: 'forge-job',
            buildRid,
            jobRid,
        },
    };

    const claim: Forge.Job.Claim = {
        job: {
            rid: jobRid,
            buildRid,
            recipeRid,
            status:      'running',
            attempt:     1,
            inputs:      { [datasetRid]: Dataset.Sequence.parse(1) },
            failure:     null,
            queuedAt:    null,
            startedAt:   new Date(),
            heartbeatAt: null,
            finishedAt:  null,
        },
        recipe: {
            rid:         recipeRid,
            producerRid: objectType.rid,
            branch:      Foundations.MAIN_BRANCH,
            runtimeConfig: {
                type:          'holocron',
                objectTypeRid: objectType.rid,
                primaryKey:    objectType.primaryKey,
                properties:    objectType.properties,
            },
            inputs: {
                [datasetRid]: {
                    kind:             'dataset',
                    gatekeeperAction: 'read',
                },
            },
            outputs: {
                [objectType.rid]: { kind: 'object-type' },
            },
            compute: {
                cpuCores: 1,
                memoryGb: 1,
            },
            publishedBy: user.userRid,
            publishedAt: new Date(),
        },
        token:   'unused',
        lastJob: null,
    };

    const kubesJob = Kubes.Job.Schema.parse({
        name:    'kubes-job-generation',
        podName: 'kubes-job-generation-pod',
        owner:   'forge',
    });

    return {
        claim,
        principal,
        kubesJob,
    };
}
