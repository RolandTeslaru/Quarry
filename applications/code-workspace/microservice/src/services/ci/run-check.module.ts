import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { CodeWorkspace } from '@quarry/shared/domain';
import { OSEnvironmentModule } from '@quarry/os-environment-microservice';
import { CodeWorkspaceModule } from '../code-workspace/code-workspace.module';
import { RunCheckProcessor } from './run-check.processor';

import CI = CodeWorkspace.CI;

/**
 * Running check runs: RunCheckProcessor takes them from `code-workspace.run-check` and runs each in an ephemeral
 * environ (OSEnvironmentService), reporting to CI through CodeWorkspaceService. Apart from CodeWorkspaceModule, so only
 * the server runs checks: tests of CI import that module alone and play the runner themselves.
 */
@Module({
    imports:   [
        CodeWorkspaceModule,
        OSEnvironmentModule,
        BullModule.registerQueue({ name: CI.Queue.RunCheck.Definition.name }),
    ],
    providers: [RunCheckProcessor],
})
export class RunCheckModule {}
