import { Module } from '@nestjs/common';
import { CatalogService } from './catalog.service';
import { HeadRepository } from './head.repository';
import { TransactionRepository } from './services/transaction/transaction.repository';
import { TransactionService } from './services/transaction/transaction.service';

@Module({
    providers: [
        CatalogService,
        HeadRepository,
        TransactionRepository,
        TransactionService,
    ],
    exports: [CatalogService],
})
export class CatalogModule {}
