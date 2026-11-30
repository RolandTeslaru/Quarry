import { Module } from '@nestjs/common';
import { KeychainModule } from '@quarry/platform-kernel/services/Keychain/keychain.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { CatalogModule } from '@quarry/catalog-microservice';
import { CodeWorkspaceModule } from '@quarry/code-workspace-microservice';
import { OSEnvironmentModule } from '@quarry/os-environment-microservice';
import { ConnectorService } from '../connector/connector.service';
import { ProbeService } from '../probe/probe.service';
import { SourceRepository } from '../source/source.repository';
import { SourceService } from '../source/source.service';
import { SyncRepository } from '../sync/sync.repository';
import { SyncService } from '../sync/sync.service';
import { DataConnectionController } from './controllers/http.controller';
import { DataConnectionRuntimeController } from './controllers/runtime-http.controller';
import { DataConnectionService } from './data-connection.service';

/**
 * The Data Connection application: sources, their syncs, and each source's connector. Its concepts in one module;
 * its controllers call DataConnectionService, its facade. A sync runs as a Forge build of its dataset, its recipe
 * published by its source's code workspace (CodeWorkspaceService); its output datasets are Catalog's, its credentials
 * Keychain's; its probes run in OS Environment's environs. Nothing of it is for other applications.
 */
@Module({
    imports:     [LibraryModule, KeychainModule, CatalogModule, CodeWorkspaceModule, OSEnvironmentModule],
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
        ConnectorService,
        ProbeService,
    ],
})
export class DataConnectionModule {}
