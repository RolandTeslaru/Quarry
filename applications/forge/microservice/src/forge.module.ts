import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { Forge } from '@quarry/shared/domain';
import { DurableModule } from '@quarry/platform-kernel/infra/durable';
import { IdentityModule } from '@quarry/platform-kernel/services/Identity/identity.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { DatasetModule } from '@quarry/datasets-microservice';
import { ForgeService } from './forge.service';
import { BuildService } from './services/build/build.service';
import { ForgeTools } from './controllers/forge.tools';
import { ScheduleTools } from './services/schedule/controllers/schedule.tools';
import { ForgeController } from './controllers/http.controller';
import { JobController } from './services/job/controllers/http.controller';
import { ForgeRepository } from './repository/forge.repository';
import { BuildRepository } from './services/build/build.repository';
import { OutputLockRepository } from './repository/output-lock.repository';
import { JobRepository } from './services/job/job.repository';
import { RecipeRepository } from './services/recipe/recipe.repository';
import { RecipeService } from './services/recipe/recipe.service';
import { JobService } from './services/job/job.service';
import { StalenessService } from './services/staleness/staleness.service';
import { ScheduleController } from './services/schedule/controllers/http.controller';
import { ScheduleRepository } from './services/schedule/schedule.repository';
import { ScheduleService } from './services/schedule/schedule.service';
import { FireScheduleProcessor } from './services/schedule/fire-schedule.processor';
import { ScheduleDatasetUpdatedProcessor } from './services/schedule/listeners/schedule-dataset-updated.processor';
import { ScheduleJobSucceededProcessor } from './services/schedule/listeners/schedule-job-succeeded.processor';

/**
 * The Forge application: recipes, builds and their jobs, and the schedules that start builds. Its concepts in one
 * module — ForgeRepository's writes span builds and jobs, ForgeService reads jobs through JobService and recipes
 * through RecipeService, and ScheduleService starts builds through ForgeService.
 * Other applications import this module and inject ForgeService, its one way in. Datasets' versions are
 * read through DatasetService; a job's token is minted by IdentityService.
 */
@Module({
    imports:     [
        IdentityModule,
        LibraryModule,
        DatasetModule,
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
    ],
    providers:   [
        ForgeTools,
        ScheduleTools,
        ForgeService, BuildService, JobService, RecipeService, StalenessService, ScheduleService,
        ForgeRepository, BuildRepository, OutputLockRepository, JobRepository, RecipeRepository, ScheduleRepository,
        FireScheduleProcessor, ScheduleDatasetUpdatedProcessor, ScheduleJobSucceededProcessor,
    ],
    exports:     [ForgeService],
})
export class ForgeModule {}
