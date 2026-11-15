import { Module } from '@nestjs/common';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { TransactionModule } from '../transaction/transaction.module';
import { CatalogService } from './catalog.service';
import { CatalogStorage } from './storage/catalog-storage.service';
import { DuckDb } from './storage/duckdb';
import { DatasetRepository } from './dataset.repository';
import { CatalogController } from './controllers/http.controller';
import { CatalogInternalController } from './controllers/internal-http.controller';

/**
 * The Catalog application: datasets, their storage and DuckDB. Other applications import this module and
 * inject CatalogService, its one way in; TransactionService and the storage stay Catalog's own.
 */
@Module({
    imports:     [LibraryModule, TransactionModule],
    controllers: [
        CatalogController,
        // /api/internal/… — service token only, for the system worker
        CatalogInternalController,
    ],
    providers:   [CatalogService, CatalogStorage, DuckDb, DatasetRepository],
    exports:     [CatalogService],
})
export class CatalogModule {}
