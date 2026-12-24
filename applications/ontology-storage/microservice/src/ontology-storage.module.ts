import { Module } from '@nestjs/common';
import { ClsModule } from 'nestjs-cls';
import { SweepModule } from '@quarry/platform-kernel/infra/sweep';
import { OntologyStorageService } from './ontology-storage.service';
import { EditQueueRepository } from './services/edit-queue/edit-queue.repository';
import { EditQueueService } from './services/edit-queue/edit-queue.service';
import { GenerationRepository } from './services/generation/generation.repository';
import { GenerationService } from './services/generation/generation.service';
import { TabularDatabase } from './services/tabular/tabular.database';
import { TabularWriteRepository } from './services/tabular/tabular-write.repository';
import { TabularService } from './services/tabular/tabular.service';

@Module({
    imports: [
        ClsModule.registerPlugins([TabularDatabase.transactions]),
        SweepModule,
    ],
    providers: [
        TabularDatabase,
        TabularWriteRepository,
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
