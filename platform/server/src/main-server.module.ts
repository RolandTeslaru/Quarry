import { Module } from '@nestjs/common';
import { McpModule } from '@nestjs/mcp';
import { SchemaMapModule } from '@quarry/architecture-microservice';
import { CatalogModule } from '@quarry/catalog-microservice';
import { CodeWorkspaceModule, IDEProxyModule, RunCheckModule } from '@quarry/code-workspace-microservice';
import { DataConnectionModule } from '@quarry/data-connection-microservice';
import { ForgeModule, RunJobModule } from '@quarry/forge-microservice';
import { KubesModule } from '@quarry/kubes-microservice';
import { ExplorationModule } from '@quarry/lineage-explorer-microservice';
import { ObjectExplorerModule } from '@quarry/object-explorer-microservice';
import { ConstellationModule } from '@quarry/constellation-microservice';
import { OntologyModule } from '@quarry/ontology-microservice';
import { KernelModule } from '@quarry/platform-kernel/kernel.module';
import { AuditController } from '@/services/Audit/controllers/http.controller';
import { GrantsController } from '@/services/Gatekeeper/controllers/http.controller';
import { IdentityController } from '@/services/Identity/controllers/http.controller';
import { AccessTokenController } from '@/services/Identity/services/access-token/controllers/http.controller';
import { KeychainController } from '@/services/Keychain/controllers/http.controller';
import { LibraryController } from '@/services/Library/controllers/http.controller';
import { LibraryTools } from '@/services/Library/controllers/library.tools';
import { RealtimeGatewayModule } from '@/services/Realtime/realtime-gateway.module';

/**
 * Quarry's one server: the platform — identity, Library, Gatekeeper's grants, Keychain, audit's store, the
 * realtime gateway, migrations — and every application, each through its own module. Applications reach each
 * other only through what their module exports. The workers, the ForgeAgent and job runtimes run apart.
 */
@Module({
    imports: [
        KernelModule,
        McpModule.forRoot({
            name:    'quarry',
            version: '0.0.1',
        }),
        RealtimeGatewayModule,
        CatalogModule,
        DataConnectionModule,
        ForgeModule,
        RunJobModule,
        CodeWorkspaceModule,
        RunCheckModule,
        IDEProxyModule,
        ExplorationModule,
        ObjectExplorerModule,
        ConstellationModule,
        SchemaMapModule,
        OntologyModule,
        KubesModule,
    ],
    providers: [LibraryTools],
    controllers: [
        IdentityController,
        AccessTokenController,
        LibraryController,
        GrantsController,
        KeychainController,
        AuditController,
    ],
})
export class MainServerModule {}
