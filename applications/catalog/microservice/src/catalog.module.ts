import { Module } from '@nestjs/common';
import { Catalog } from '@quarry/shared/domain';
import { DurableModule } from '@quarry/platform-kernel/infra/durable';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { CatalogService } from './catalog.service';
import { CatalogController } from './controllers/http.controller';
import { DatasetService } from './services/dataset/dataset.service';
import { DatasetRepository } from './services/dataset/dataset.repository';
import { TransactionService } from './services/transaction/transaction.service';
import { TransactionRepository } from './services/transaction/transaction.repository';
import { DuckDb } from './storage/duckdb';

/**
 * The Catalog application: datasets, their transactions, their storage and DuckDB. Other applications import this
 * module and inject CatalogService, its one way in.
 */
@Module({
    imports:     [
        LibraryModule,
        DurableModule.registerEvent(Catalog.DurableEvent.DatasetUpdated),
    ],
    controllers: [CatalogController],
    providers:   [
        CatalogService,
        DatasetService,
        DatasetRepository,
        TransactionService,
        TransactionRepository,
        DuckDb,
    ],
    exports:     [CatalogService],
})
export class CatalogModule {}
