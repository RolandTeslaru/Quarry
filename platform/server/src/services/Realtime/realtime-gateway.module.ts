import { Module } from '@nestjs/common';
import { ForgeModule } from '@quarry/forge-microservice';
import { IdentityModule } from '@quarry/platform-kernel/services/Identity/identity.module';
import { RealtimeGateway } from './realtime.gateway';

/** The browsers' /socket: one connection each, relaying what every application emits (kernel RealtimeModule). */
@Module({
    imports:   [IdentityModule, ForgeModule],
    providers: [RealtimeGateway],
})
export class RealtimeGatewayModule {}
