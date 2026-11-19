import { BullModule } from '@nestjs/bullmq';
import { Module, forwardRef } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import { DurableModule } from '@quarry/platform-kernel/infra/durable';
import { CatalogModule } from '@quarry/catalog-microservice';
import { CodeWorkspaceModule } from '@quarry/code-workspace-microservice';
import { ForgeModule } from '@quarry/forge-microservice';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { ObjectTypeModule } from '../object-type/object-type.module';
import { HolocronService } from './holocron.service';
import { HolocronRuntimeController } from './controllers/runtime-http.controller';
import { EditQueueRepository } from './edit-queue/edit-queue.repository';
import { RecipeChangedProcessor } from './listeners/recipe-changed.processor';
import { PipelineRepository } from './pipeline/pipeline.repository';
import { PipelineService } from './pipeline/pipeline.service';
import { TabularIndexDatabase } from './tabular/tabular-index.database';
import { TabularIndexRepository } from './tabular/tabular-index.repository';

/** Holocron: the ontology's object storage — where its objects are indexed, and later read from. Indexes object types' definitions. */
@Module({
    imports:     [
        forwardRef(() => ObjectTypeModule), CatalogModule, CodeWorkspaceModule, ForgeModule, LibraryModule,
        // the durable events it listens to: their queues, relayed and swept, and consumed here (listeners/)
        DurableModule.registerQueue(Ontology.HolocronEventListener.RecipeChanged),
        BullModule.registerQueue({ name: Ontology.HolocronEventListener.RecipeChanged.name }),
    ],
    controllers: [
        // a running index job's runtime: its login to the index
        HolocronRuntimeController,
    ],
    providers:   [TabularIndexDatabase, TabularIndexRepository, EditQueueRepository, PipelineRepository, PipelineService, HolocronService, RecipeChangedProcessor],
    exports:     [HolocronService],
})
export class HolocronModule {}
