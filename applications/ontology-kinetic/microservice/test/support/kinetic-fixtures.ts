import { Module } from '@nestjs/common';
import { KernelModule } from '@quarry/platform-kernel/kernel.module';
import { ResourceHarness } from '@quarry/platform-kernel/testing/resource-harness';
import { startTestServer } from '@quarry/platform-kernel/testing/test-server';
import { OntologyKineticModule } from '@quarry/ontology-kinetic-microservice';
import { OntologySemanticService } from '@quarry/ontology-semantic-microservice';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';

@Module({ imports: [KernelModule, OntologyKineticModule] })
class KineticTestModule {}



export class KineticHarness extends ResourceHarness {

    public readonly semantic = this.get(OntologySemanticService);



    public readonly storage = this.get(OntologyStorageService);



    public static async start(): Promise<KineticHarness> {
        return new KineticHarness(await startTestServer(KineticTestModule));
    }
}
