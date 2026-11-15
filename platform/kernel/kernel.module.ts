import { Module, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from '@quarry/platform-kernel/auth/auth.guard';
import { HealthController } from '@quarry/platform-kernel/http/health.controller';
import { DurableModule, DurableQueueInternalController } from '@quarry/platform-kernel/infra/durable';
import { InfraModule } from '@quarry/platform-kernel/infra/infra.module';
import { AuditModule } from '@quarry/platform-kernel/services/Audit/audit.module';
import { AuditRelayMiddleware } from '@quarry/platform-kernel/services/Audit/audit-relay';
import { GatekeeperModule } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.module';
import { RequestMemoMiddleware } from '@quarry/platform-kernel/services/Gatekeeper/request-memo';
import { IdentityModule } from '@quarry/platform-kernel/services/Identity/identity.module';
import { KeychainModule } from '@quarry/platform-kernel/services/Keychain/keychain.module';
import { LibraryModule } from '@quarry/platform-kernel/services/Library/library.module';
import { RealtimeModule } from '@quarry/platform-kernel/services/Realtime/realtime.module';

/**
 * The platform under every application, once per server: queues and storage, the durable outbox, the kernel's
 * services, the auth guard on every route and the request middleware. The main server imports it beside the
 * applications; an application's tests import it beside that application.
 */
@Module({
    imports: [
        InfraModule,
        DurableModule.forRoot(),
        RealtimeModule,
        AuditModule,
        IdentityModule,
        LibraryModule,
        GatekeeperModule,
        KeychainModule,
    ],
    controllers: [
        HealthController,
        // /api/internal/… — service token only: the system worker's sweep of every durable queue's outbox
        DurableQueueInternalController,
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
        consumer.apply(RequestMemoMiddleware, AuditRelayMiddleware).forRoutes('*');
    }
}
