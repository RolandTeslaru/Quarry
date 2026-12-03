import { Module } from '@nestjs/common';
import { IdentityModule } from '@quarry/platform-kernel/services/Identity/identity.module';
import { KeychainModule } from '@quarry/platform-kernel/services/Keychain/keychain.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { CatalogModule } from '@quarry/catalog-microservice';
import { ForgeModule } from '@quarry/forge-microservice';
import { KubesModule } from '@quarry/kubes-microservice';
import { ForgeJobRunnerService } from './services/forge-job-runner/forge-job-runner.service';
import { ProbeService } from './services/probe/probe.service';
import { PublisherService } from './services/publisher/publisher.service';
import { SourceRepository } from './services/source/source.repository';
import { SourceService } from './services/source/source.service';
import { SyncRepository } from './services/sync/sync.repository';
import { SyncService } from './services/sync/sync.service';
import { DataConnectionController } from './controllers/http.controller';
import { DataConnectionRuntimeController } from './controllers/runtime-http.controller';
import { DataConnectionService } from './data-connection.service';

/**
 * The Data Connection application: sources, their syncs, and each source's connector. Its concepts in one module;
 * its controllers call DataConnectionService, its facade. A sync runs as a Forge build of its dataset, its recipe
 * published by Data Connection for its source (PublisherService); its output datasets are Catalog's, its credentials
 * Keychain's; its probes run in Kubes environs. Nothing of it is for other applications.
 */
@Module({
    imports:     [IdentityModule, LibraryModule, KeychainModule, CatalogModule, ForgeModule, KubesModule],
    controllers: [
        // /api/data-connection/sources/… for people
        DataConnectionController,
        // /api/data-connection/sources/:rid/connection for a running sync job's runtime
        DataConnectionRuntimeController,
    ],
    providers:   [
        DataConnectionService,
        SourceService, SourceRepository,
        SyncService, SyncRepository,
        ProbeService,
        PublisherService,
        ForgeJobRunnerService,
    ],
})
export class DataConnectionModule {}
