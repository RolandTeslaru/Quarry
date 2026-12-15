import { Module } from '@nestjs/common';
import { Dataset } from '@quarry/shared/domain';
import { DurableModule } from '@quarry/platform-kernel/infra/durable';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { CatalogModule } from '@quarry/platform-kernel/services/Catalog/catalog.module';
import { DatasetController } from './controllers/http.controller';
import { DatasetTools } from './controllers/dataset.tools';
import { DatasetService } from './dataset.service';
import { DatasetRepository } from './dataset.repository';
import { FileInferenceService } from './services/file-inference/file-inference.service';
import { ViewService } from './services/view/view.service';
import { ViewRepository } from './services/view/view.repository';
import { VersionReader } from './storage/version-reader';

@Module({
    imports:     [
        CatalogModule,
        LibraryModule,
        DurableModule.registerEvent(Dataset.DurableEvent.DatasetUpdated),
    ],
    controllers: [DatasetController],
    providers:   [
        DatasetTools,
        DatasetService,
        DatasetRepository,
        FileInferenceService,
        ViewService,
        ViewRepository,
        VersionReader,
    ],
    exports:     [DatasetService],
})
export class DatasetModule {}
