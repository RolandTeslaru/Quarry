import { BullModule } from '@nestjs/bullmq';
import { Module, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ClsModule } from 'nestjs-cls';
import { db } from '@quarry/platform-kernel/db/pool';
import { transactionPlugin } from '@quarry/platform-kernel/db/transactional';
import { AuthGuard } from '@quarry/platform-kernel/auth/auth.guard';
import { HealthController } from '@quarry/platform-kernel/http/health.controller';
import { DurableModule } from '@quarry/platform-kernel/infra/durable';
import { InfraModule } from '@quarry/platform-kernel/infra/infra.module';
import { QUEUE_PREFIX, redisConnection } from '@quarry/platform-kernel/infra/redis';
import { SweepModule } from '@quarry/platform-kernel/infra/sweep';
import { AuditModule } from '@quarry/platform-kernel/services/Audit/audit.module';
import { CatalogModule } from '@quarry/platform-kernel/services/Catalog/catalog.module';
import { GatekeeperModule } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.module';
import { RequestMemoMiddleware } from '@quarry/platform-kernel/services/Gatekeeper/request-memo';
import { IdentityModule } from '@quarry/platform-kernel/services/Identity/identity.module';
import { KeychainModule } from '@quarry/platform-kernel/services/Keychain/keychain.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { RealtimeModule } from '@quarry/platform-kernel/services/Realtime/realtime.module';

/**
 * The platform under every application, once per server: queues and storage, the durable outbox, the sweeps, the
 * kernel's services, the auth guard on every route and the request middleware. Queues an application consumes in the server
 * (a @Processor: Holocron's durable event listeners) connect through BullModule's root here. The main server imports it beside the
 * applications; an application's tests import it beside that application.
 */
@Module({
    imports: [
        ClsModule.forRoot({ plugins: [transactionPlugin(db)] }),
        InfraModule,
        BullModule.forRootAsync({ useFactory: () => ({ connection: redisConnection(), prefix: QUEUE_PREFIX }) }),
        DurableModule.forRoot(),
        SweepModule,
        RealtimeModule,
        AuditModule,
        CatalogModule,
        IdentityModule,
        LibraryModule,
        GatekeeperModule,
        KeychainModule,
    ],
    controllers: [
        HealthController,
    ],
    providers: [
        { provide: APP_GUARD, useClass: AuthGuard },
    ],
    exports: [
        IdentityModule,
        LibraryModule,
        KeychainModule,
    ],
})
export class KernelModule implements NestModule {
    configure(consumer: MiddlewareConsumer): void {
        consumer.apply(RequestMemoMiddleware).forRoutes('*');
    }
}
