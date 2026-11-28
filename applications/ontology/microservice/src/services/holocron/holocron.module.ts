import { BullModule } from '@nestjs/bullmq';
import { Module, forwardRef } from '@nestjs/common';
import { Holocron } from '@quarry/shared/domain';
import { DurableModule } from '@quarry/platform-kernel/infra/durable';
import { CatalogModule } from '@quarry/catalog-microservice';
import { CodeWorkspaceModule } from '@quarry/code-workspace-microservice';
import { ForgeModule } from '@quarry/forge-microservice';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { ObjectTypeModule } from '../object-type/object-type.module';
import { LinkTypeModule } from '../link-type/link-type.module';
import { HolocronService } from './holocron.service';
import { ObjectTypeMethods } from './methods/holocron-object-type.methods.service';
import { HolocronController } from './controllers/http.controller';
import { HolocronRuntimeController } from './controllers/runtime-http.controller';
import { EditQueueRepository } from './edit-queue/edit-queue.repository';
import { ObjectDatabaseService } from './object-database/object-database.service';
import { GenerationRepository } from './generation/generation.repository';
import { GenerationService } from './generation/generation.service';
import { BackingDatasetUpdatedProcessor } from './listeners/backing-dataset-updated.processor';
import { BuildCanceledProcessor } from './listeners/build-canceled.processor';
import { JobFailedProcessor } from './listeners/job-failed.processor';
import { RecipeChangedProcessor } from './listeners/recipe-changed.processor';
import { PipelineRepository } from './pipeline/pipeline.repository';
import { PipelineService } from './pipeline/pipeline.service';
import { TabularIndexDatabase } from './object-database/tabular/tabular-index.database';
import { TabularIndexRepository } from './object-database/tabular/tabular-index.repository';

/** Holocron: the ontology's object storage — where its objects are indexed, and later read from. Indexes object types' definitions. */
@Module({
    imports:     [
        forwardRef(() => ObjectTypeModule), forwardRef(() => LinkTypeModule), CatalogModule, CodeWorkspaceModule, ForgeModule, LibraryModule,
        // the durable events it listens to: their queues, relayed and swept, and consumed here (listeners/)
        DurableModule.registerQueue(
            Holocron.EventListener.RecipeChanged,
            Holocron.EventListener.BackingDatasetUpdated,
            Holocron.EventListener.JobFailed,
            Holocron.EventListener.BuildCanceled,
        ),
        BullModule.registerQueue(
            { name: Holocron.EventListener.RecipeChanged.name },
            { name: Holocron.EventListener.BackingDatasetUpdated.name },
            { name: Holocron.EventListener.JobFailed.name },
            { name: Holocron.EventListener.BuildCanceled.name },
        ),
    ],
    controllers: [
        // users: an object type's indexation, on request
        HolocronController,
        // a running generation job's runtime: its login to the object database
        HolocronRuntimeController,
    ],
    providers:   [TabularIndexDatabase, TabularIndexRepository, GenerationRepository, GenerationService, EditQueueRepository, ObjectDatabaseService, PipelineRepository, PipelineService, ObjectTypeMethods, HolocronService, RecipeChangedProcessor, BackingDatasetUpdatedProcessor, JobFailedProcessor, BuildCanceledProcessor],
    exports:     [HolocronService],
})
export class HolocronModule {}
