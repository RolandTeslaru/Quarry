import { Module } from '@nestjs/common';
import { Forge } from '@quarry/shared/domain';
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



export function asJob(user: Principal.User, jobRid = Forge.Job.createRid()): Principal.User {
    return {
        ...user,
        via: 'forge-job',
        provenance: {
            type:     'forge-job',
            buildRid: Forge.Build.createRid(),
            jobRid,
        },
    };
}
