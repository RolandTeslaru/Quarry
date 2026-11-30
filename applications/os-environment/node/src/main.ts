// load-env first: reflect-metadata and the env every other module reads.
import './load-env';
import { NestFactory } from '@nestjs/core';
import { System } from '@quarry/shared/server/system';
import { OSEnvironmentAPIClient } from './clients/os-environment-api.client';
import { config } from './config';
import { NodeModule } from './node.module';

System.log.setAppName('OSEnvironmentNode');

const log = System.log.withContext('Node');

async function bootstrap(): Promise<void> {
    const app = await NestFactory.create(NodeModule);

    // Started alongside the server, it may come up first. Before listen: listen's init is what registers the node.
    await app.get(OSEnvironmentAPIClient).waitForServer();

    app.enableShutdownHooks();

    await app.listen(config.port);

    log.info('Node listening', {
        port: config.port,
        name: config.name,
    });
}

bootstrap().catch((error: unknown) => {
    log.error('Node boot failed', { error });
    process.exit(1);
});
