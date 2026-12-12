import { Module } from '@nestjs/common';
import { Dataset } from '@quarry/shared/domain';
import { DurableModule } from '@quarry/platform-kernel/infra/durable';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { CatalogModule } from '@quarry/platform-kernel/services/Catalog/catalog.module';
import { DatasetController } from './controllers/http.controller';
import { DatasetService } from './dataset.service';
import { DatasetRepository } from './dataset.repository';
import { FileInferenceService } from './services/file-inference/file-inference.service';
import { TransactionRepository } from './services/transaction/transaction.repository';
import { TransactionService } from './services/transaction/transaction.service';
import { ViewService } from './services/view/view.service';
import { ViewRepository } from './services/view/view.repository';
import { DuckDb } from './storage/duckdb';
import { VersionReader } from './storage/version-reader';

@Module({
    imports:     [
        CatalogModule,
        LibraryModule,
        DurableModule.registerEvent(Dataset.DurableEvent.DatasetUpdated),
    ],
    controllers: [DatasetController],
    providers:   [
        DatasetService,
        DatasetRepository,
        FileInferenceService,
        TransactionService,
        TransactionRepository,
        ViewService,
        ViewRepository,
        DuckDb,
        VersionReader,
    ],
    exports:     [DatasetService],
})
export class DatasetModule {}
