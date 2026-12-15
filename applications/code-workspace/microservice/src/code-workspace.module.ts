import { Module } from '@nestjs/common';
import { CodeWorkspace } from '@quarry/shared/domain';
import { DurableModule } from '@quarry/platform-kernel/infra/durable';
import { IdentityModule } from '@quarry/platform-kernel/services/Identity/identity.module';
import { KeychainModule } from '@quarry/platform-kernel/services/Keychain/keychain.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { DatasetModule } from '@quarry/datasets-microservice';
import { ForgeModule } from '@quarry/forge-microservice';
import { KubesModule } from '@quarry/kubes-microservice';
import { CodeWorkspaceService } from './code-workspace.service';
import { CodeWorkspaceRepository } from './code-workspace.repository';
import { CIService } from './services/ci/ci.service';
import { PublisherService } from './services/publisher/publisher.service';
import { CheckRunRepository } from './services/ci/check-run/check-run.repository';
import { GitRepos } from './services/git/git-repos';
import { GitService } from './services/git/git.service';
import { CodeWorkspaceTools } from './controllers/code-workspace.tools';
import { CodeWorkspaceController } from './controllers/http.controller';
import { CIController } from './services/ci/controllers/http.controller';
import { GitController } from './services/git/git.controller';
import { IDESessionService } from './services/ide-session/ide-session.service';
import { ForgeJobRunnerService } from './services/forge-job-runner/forge-job-runner.service';

import CI = CodeWorkspace.CI;

/**
 * The Code Workspaces application: the resource, its bare Git repository, Git over HTTP (git.controller), IDE
 * sessions — Kubes environs (IDESessionService), reached through the IDE proxy (IDEProxyModule) — and checks, queued for every pushed branch head (CIService); the server runs them
 * (RunCheckModule). Datasets come from DatasetService, recipes Forge's (ForgeService); the tokens checks and
 * sessions act with are minted by IdentityService. Other applications get CodeWorkspaceService, its facade: to keep
 * their own code in a workspace (createFromRepositoryTemplate, commitFiles).
 */
@Module({
    imports:     [
        IdentityModule,
        KeychainModule,
        LibraryModule,
        DatasetModule,
        ForgeModule,
        KubesModule,
        DurableModule.registerQueue(CI.DurableQueue.RunCheck),
    ],
    controllers: [
        CodeWorkspaceController,
        // /api/code-workspaces/:rid/check-runs — CI's
        CIController,
        // /api/git/… — Git over HTTP, for sessions and check runs
        GitController,
    ],
    providers:   [
        CodeWorkspaceTools,
        CodeWorkspaceService,
        CodeWorkspaceRepository,
        CheckRunRepository,
        CIService,
        IDESessionService,
        PublisherService,
        ForgeJobRunnerService,
        GitService,
        GitRepos,
    ],
    exports:     [CodeWorkspaceService],
})
export class CodeWorkspaceModule {}
