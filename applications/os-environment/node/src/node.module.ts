import { Module } from '@nestjs/common';
import { HealthController } from './controllers/http.controller';
import { DockerDriver } from './drivers/docker-driver';
import { RegistrationService } from './services/registration/registration.service';
import { EnvironRuntimeController } from './services/environ-runtime/controllers/http.controller';
import { EnvironRuntimeService } from './services/environ-runtime/environ-runtime.service';

/**
 * An OS Environment node: registers with the server's node API and heartbeats, and runs the environs the service
 * places on it, as Docker containers. No database: the service does every Postgres write.
 */
@Module({
    controllers: [HealthController, EnvironRuntimeController],
    providers:   [RegistrationService, DockerDriver, EnvironRuntimeService],
})
export class NodeModule {}
