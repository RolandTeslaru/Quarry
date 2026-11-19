import { Module } from '@nestjs/common';
import { Catalog } from '@quarry/shared/domain';
import { DurableModule } from '@quarry/platform-kernel/infra/durable';
import { TransactionService } from './transaction.service';
import { TransactionRepository } from './transaction.repository';
import { TransactionController } from './controllers/http.controller';
import { DuckDb } from '../catalog/storage/duckdb';

/**
 * The dataset write protocol and view resolution, inside Catalog. TransactionService is the way in — for
 * CatalogService, and for jobs' runtimes through TransactionController. Catalog's one DuckDB is provided here,
 * for TransactionService's writes and CatalogService's reads.
 */
@Module({
    imports:     [DurableModule.registerEvent(Catalog.DurableEvent.DatasetUpdated)],
    controllers: [TransactionController],
    providers:   [TransactionService, TransactionRepository, DuckDb],
    exports:     [TransactionService, DuckDb],
})
export class TransactionModule {}
