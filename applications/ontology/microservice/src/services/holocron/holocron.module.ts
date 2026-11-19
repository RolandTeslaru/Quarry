import { Module, forwardRef } from '@nestjs/common';
import { CatalogModule } from '@quarry/catalog-microservice';
import { CodeWorkspaceModule } from '@quarry/code-workspace-microservice';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { ObjectTypeModule } from '../object-type/object-type.module';
import { HolocronService } from './holocron.service';
import { HolocronRuntimeController } from './controllers/runtime-http.controller';
import { EditQueueRepository } from './edit-queue/edit-queue.repository';
import { HolocronPipelineService } from './pipeline/pipeline.service';
import { TabularIndexDatabase } from './tabular/tabular-index.database';
import { TabularIndexRepository } from './tabular/tabular-index.repository';

/** Holocron: the ontology's object storage — where its objects are indexed, and later read from. Indexes object types' definitions. */
@Module({
    imports:     [forwardRef(() => ObjectTypeModule), CatalogModule, CodeWorkspaceModule, LibraryModule],
    controllers: [
        // a running index job's runtime: its login to the index
        HolocronRuntimeController,
    ],
    providers:   [TabularIndexDatabase, TabularIndexRepository, EditQueueRepository, HolocronPipelineService, HolocronService],
    exports:     [HolocronService],
})
export class HolocronModule {}
