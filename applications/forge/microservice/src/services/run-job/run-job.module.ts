import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { Forge } from '@quarry/shared/domain';
import { IdentityModule } from '@quarry/platform-kernel/services/Identity/identity.module';
import { KubesModule } from '@quarry/kubes-microservice';
import { ForgeModule } from '../forge/forge.module';
import { RunJobProcessor } from './run-job.processor';

/**
 * Running jobs: RunJobProcessor takes them from `forge.run-job` and runs each in a job (KubesService), reporting to
 * Forge through ForgeService. Apart from ForgeModule, so only the server runs jobs: tests of Forge import that module
 * alone and play the runner themselves.
 */
@Module({
    imports:   [
        DiscoveryModule,
        IdentityModule,
        ForgeModule,
        KubesModule,
        BullModule.registerQueue({ name: Forge.Queue.RunJob.Definition.name }),
    ],
    providers: [RunJobProcessor],
})
export class RunJobModule {}
