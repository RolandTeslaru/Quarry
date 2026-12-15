import { Module } from '@nestjs/common';
import { ClsModule } from 'nestjs-cls';
import { OntologyStorageService } from './ontology-storage.service';
import { EditQueueRepository } from './services/edit-queue/edit-queue.repository';
import { EditQueueService } from './services/edit-queue/edit-queue.service';
import { GenerationRepository } from './services/generation/generation.repository';
import { GenerationService } from './services/generation/generation.service';
import { TabularDatabase } from './services/tabular/tabular.database';
import { TabularRepository } from './services/tabular/tabular.repository';
import { TabularService } from './services/tabular/tabular.service';

@Module({
    imports:   [ClsModule.registerPlugins([TabularDatabase.transactions])],
    providers: [
        TabularDatabase,
        TabularRepository,
        TabularService,
        EditQueueRepository,
        EditQueueService,
        GenerationRepository,
        GenerationService,
        OntologyStorageService,
    ],
    exports:   [OntologyStorageService],
})
export class OntologyStorageModule {}
