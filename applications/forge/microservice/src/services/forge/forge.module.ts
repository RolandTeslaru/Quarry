import { BullModule } from '@nestjs/bullmq';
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
import { ScheduleController } from '../schedule/controllers/http.controller';
import { ScheduleRepository } from '../schedule/schedule.repository';
import { ScheduleService } from '../schedule/schedule.service';
import { FireScheduleProcessor } from '../schedule/fire-schedule.processor';
import { ScheduleDatasetUpdatedProcessor } from '../schedule/listeners/schedule-dataset-updated.processor';
import { ScheduleJobSucceededProcessor } from '../schedule/listeners/schedule-job-succeeded.processor';

/**
 * The Forge application: recipes, builds and their jobs, and the schedules that start builds. Its concepts in one
 * module — ForgeRepository's writes span builds and jobs, ForgeService reads jobs through JobService and recipes
 * through RecipeService, and ScheduleService starts builds through ForgeService.
 * Other applications import this module and inject ForgeService, its one way in. Datasets' versions are
 * read from Catalog (CatalogService); a job's token is minted by IdentityService.
 */
@Module({
    imports:     [
        IdentityModule,
        LibraryModule,
        CatalogModule,
        DurableModule.registerQueue(Forge.DurableQueue.RunJob),
        DurableModule.registerEvent(Forge.DurableEvent.RecipeChanged, Forge.DurableEvent.JobSucceeded, Forge.DurableEvent.JobFailed, Forge.DurableEvent.BuildCanceled),
        // the durable events event-triggered schedules fire on: their queues, relayed and swept, and consumed here
        DurableModule.registerQueue(
            Forge.EventListener.ScheduleDatasetUpdated,
            Forge.EventListener.ScheduleJobSucceeded,
        ),
        BullModule.registerQueue(
            { name: Forge.EventListener.ScheduleDatasetUpdated.name },
            { name: Forge.EventListener.ScheduleJobSucceeded.name },
            // time schedules' timers: their BullMQ job schedulers add to it
            { name: Forge.Queue.FireSchedule.Definition.name },
        ),
    ],
    controllers: [
        ForgeController,
        JobController,
        ScheduleController,
        // /api/forge-agent/… — the ForgeAgent token only
        ForgeAgentController,
    ],
    providers:   [
        ForgeService, JobService, RecipeService, StalenessService, ScheduleService,
        ForgeRepository, BuildRepository, OutputLockRepository, JobRepository, RecipeRepository, ScheduleRepository,
        FireScheduleProcessor, ScheduleDatasetUpdatedProcessor, ScheduleJobSucceededProcessor,
    ],
    exports:     [ForgeService],
})
export class ForgeModule {}
