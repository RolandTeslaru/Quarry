import { Module } from '@nestjs/common';
import { CodeWorkspace } from '@quarry/shared/domain';
import { DurableModule } from '@quarry/platform-kernel/infra/durable';
import { IdentityModule } from '@quarry/platform-kernel/services/Identity/identity.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { CatalogModule } from '@quarry/catalog-microservice';
import { ForgeModule } from '@quarry/forge-microservice';
import { CodeWorkspaceService } from './code-workspace.service';
import { CodeWorkspaceRepository } from './code-workspace.repository';
import { CIService } from './services/ci/ci.service';
import { PublisherService } from './services/publisher/publisher.service';
import { CheckRunRepository } from './services/ci/check-run/check-run.repository';
import { GitRepos } from './services/git/git-repos';
import { GitService } from './services/git/git.service';
import { CodeWorkspaceWorkerClient } from './worker/code-workspace-worker.client';
import { CodeWorkspaceController } from './controllers/http.controller';
import { CodeWorkspaceInternalController } from './controllers/internal-http.controller';
import { CIController } from './services/ci/controllers/http.controller';
import { GitController } from './services/git/git.controller';

import CI = CodeWorkspace.CI;

/**
 * The Code Workspaces application: the resource, its bare Git repository, Git over HTTP (git.controller), and
 * sessions — which the code workspace worker runs; the server checks permissions and calls its API
 * (CodeWorkspaceWorkerClient) — and checks, queued for every pushed branch head (CIService); the server runs them
 * (RunCheckModule). Datasets are Catalog's (CatalogService), recipes Forge's (ForgeService); the tokens checks and
 * sessions act with are minted by IdentityService. Other applications get CodeWorkspaceService, its facade: to keep
 * their own code in a workspace (createFromRepositoryTemplate, commitFiles).
 */
@Module({
    imports:     [
        IdentityModule,
        LibraryModule,
        CatalogModule,
        ForgeModule,
        DurableModule.registerQueue(CI.DurableQueue.RunCheck),
    ],
    controllers: [
        CodeWorkspaceController,
        // /api/code-workspaces/:rid/check-runs — CI's
        CIController,
        // /api/git/… — Git over HTTP, for sessions and check runs
        GitController,
        // /api/internal/… — service token only: the code workspace worker's session credentials
        CodeWorkspaceInternalController,
    ],
    providers:   [
        CodeWorkspaceService,
        CodeWorkspaceRepository,
        CheckRunRepository,
        CIService,
        PublisherService,
        GitService,
        GitRepos,
        CodeWorkspaceWorkerClient,
    ],
    exports:     [CodeWorkspaceService],
})
export class CodeWorkspaceModule {}
