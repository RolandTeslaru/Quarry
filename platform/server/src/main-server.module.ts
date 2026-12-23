import { Module } from '@nestjs/common';
import { McpModule } from '@nestjs/mcp';
import { SchemaMapModule } from '@quarry/architecture-microservice';
import { DatasetModule } from '@quarry/datasets-microservice';
import { MediasetModule } from '@quarry/mediasets-microservice';
import { CodeWorkspaceModule, IDEProxyModule, RunCheckModule } from '@quarry/code-workspace-microservice';
import { DataConnectionModule } from '@quarry/data-connection-microservice';
import { ForgeModule, RunJobModule } from '@quarry/forge-microservice';
import { KubesModule } from '@quarry/kubes-microservice';
import { ExplorationModule } from '@quarry/lineage-explorer-microservice';
import { ObjectExplorerModule } from '@quarry/object-explorer-microservice';
import { ConstellationModule } from '@quarry/constellation-microservice';
import { DossierModule } from '@quarry/dossier-microservice';
import { HolocronModule } from '@quarry/holocron-microservice';
import { OntologySemanticModule } from '@quarry/ontology-semantic-microservice';
import { OntologyKineticModule } from '@quarry/ontology-kinetic-microservice';
import { OntologyQueryModule } from '@quarry/ontology-query-microservice';
import { OntologyStorageModule } from '@quarry/ontology-storage-microservice';
import { KernelModule } from '@quarry/platform-kernel/kernel.module';
import { AuditTools } from '@/services/Audit/controllers/audit.tools';
import { AuditController } from '@/services/Audit/controllers/http.controller';
import { GatekeeperTools } from '@/services/Gatekeeper/controllers/gatekeeper.tools';
import { GrantsController } from '@/services/Gatekeeper/controllers/http.controller';
import { IdentityController } from '@/services/Identity/controllers/http.controller';
import { IdentityTools } from '@/services/Identity/controllers/identity.tools';
import { KeychainController } from '@/services/Keychain/controllers/http.controller';
import { KeychainTools } from '@/services/Keychain/controllers/keychain.tools';
import { LibraryController } from '@/services/Library/controllers/http.controller';
import { LibraryTools } from '@/services/Library/controllers/library.tools';
import { RealtimeGatewayModule } from '@/services/Realtime/realtime-gateway.module';
import { SkillTools } from '@/services/Skills/controllers/skill.tools';
import { QUARRY_INSTRUCTIONS } from '@/services/Skills/instructions';
import { SkillService } from '@/services/Skills/skill.service';

/**
 * Quarry's one server: the platform — identity, Library, Gatekeeper's grants, Keychain, audit's store, the
 * realtime gateway, migrations — and every application, each through its own module. Applications reach each
 * other only through what their module exports. The workers, the ForgeAgent and job runtimes run apart.
 */
@Module({
    imports: [
        KernelModule,
        McpModule.forRoot({
            name:         'quarry',
            version:      '0.0.1',
            instructions: QUARRY_INSTRUCTIONS,
        }),
        RealtimeGatewayModule,
        DatasetModule,
        MediasetModule,
        DataConnectionModule,
        ForgeModule,
        RunJobModule,
        CodeWorkspaceModule,
        RunCheckModule,
        IDEProxyModule,
        ExplorationModule,
        ObjectExplorerModule,
        ConstellationModule,
        DossierModule,
        SchemaMapModule,
        OntologySemanticModule,
        OntologyKineticModule,
        OntologyQueryModule,
        OntologyStorageModule,
        HolocronModule,
        KubesModule,
    ],
    providers: [
        AuditTools,
        GatekeeperTools,
        IdentityTools,
        KeychainTools,
        LibraryTools,
        SkillService,
        SkillTools,
    ],
    controllers: [
        IdentityController,
        LibraryController,
        GrantsController,
        KeychainController,
        AuditController,
    ],
})
export class MainServerModule {}
