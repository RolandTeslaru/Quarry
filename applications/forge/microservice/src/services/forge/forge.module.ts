import { Module } from '@nestjs/common';
import { Forge } from '@quarry/shared/domain';
import { DurableModule } from '@quarry/platform-kernel/infra/durable';
import { IdentityModule } from '@quarry/platform-kernel/services/Identity/identity.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { CatalogModule } from '@quarry/catalog-microservice';
import { ForgeService } from './forge.service';
import { ForgeController } from './controllers/http.controller';
import { ForgeAgentController } from './controllers/agent-http.controller';
import { JobController } from '../job/controllers/http.controller';
import { ForgeRepository } from './repository/forge.repository';
import { BuildRepository } from './repository/build.repository';
import { OutputLockRepository } from './repository/output-lock.repository';
import { JobRepository } from '../job/job.repository';
import { RecipeRepository } from '../recipe/recipe.repository';
import { RecipeService } from '../recipe/recipe.service';
import { JobService } from '../job/job.service';
import { StalenessService } from '../staleness/staleness.service';

/**
 * The Forge application: recipes, builds and their jobs. Its three concepts in one module — ForgeRepository's
 * writes span builds and jobs, and ForgeService reads jobs through JobService and recipes through RecipeService.
 * Other applications import this module and inject ForgeService, its one way in. Datasets' versions are
 * read from Catalog (CatalogService); a job's token is minted by IdentityService.
 */
@Module({
    imports:     [
        IdentityModule,
        LibraryModule,
        CatalogModule,
        DurableModule.registerQueue(Forge.DurableQueue.RunJob),
        DurableModule.registerEvent(Forge.DurableEvent.RecipeChanged, Forge.DurableEvent.JobSucceeded, Forge.DurableEvent.JobFailed),
    ],
    controllers: [
        ForgeController,
        JobController,
        // /api/forge-agent/… — the ForgeAgent token only
        ForgeAgentController,
    ],
    providers:   [ForgeService, JobService, RecipeService, StalenessService, ForgeRepository, BuildRepository, OutputLockRepository, JobRepository, RecipeRepository],
    exports:     [ForgeService],
})
export class ForgeModule {}
