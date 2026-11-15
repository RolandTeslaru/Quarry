import { Module } from '@nestjs/common';
import { CatalogModule } from '@quarry/catalog-microservice';
import { ForgeModule } from '@quarry/forge-microservice';
import { SourceModule } from '../source/source.module';
import { PublisherService } from '../publisher/publisher.service';
import { SyncService } from './sync.service';
import { SyncRepository } from './sync.repository';
import { SyncController } from './controllers/http.controller';

/** Syncs; their output datasets are Catalog's (CatalogService), their recipes Forge's (ForgeService). */
@Module({
    imports:     [SourceModule, CatalogModule, ForgeModule],
    controllers: [SyncController],
    providers:   [SyncService, SyncRepository, PublisherService],
    exports:     [SyncService],
})
export class SyncModule {}
