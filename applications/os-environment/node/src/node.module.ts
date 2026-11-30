import { Module } from '@nestjs/common';
import { OSEnvironmentAPIClient } from './clients/os-environment-api.client';
import { HealthController } from './controllers/http.controller';
import { NodeRegistration } from './registration/node-registration';

/**
 * An OS Environment node: registers with the server's node API and heartbeats. No database: the service does every
 * Postgres write.
 */
@Module({
    controllers: [HealthController],
    providers:   [OSEnvironmentAPIClient, NodeRegistration],
})
export class NodeModule {}
