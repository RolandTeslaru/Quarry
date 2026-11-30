// load-env first: reflect-metadata and the env every other module reads.
import './load-env';
import { NestFactory } from '@nestjs/core';
import { System } from '@quarry/shared/server/system';
import { config } from './config';
import { NodeExceptionFilter } from './controllers/node-exception.filter';
import { NodeModule } from './node.module';

System.log.setAppName('OSEnvironmentNode');

const log = System.log.withContext('Node');

async function bootstrap(): Promise<void> {
    const app = await NestFactory.create(NodeModule);

    app.useGlobalFilters(new NodeExceptionFilter());
    app.enableShutdownHooks();

    await app.listen(config.port, config.host);

    log.info('Node listening', {
        host: config.host,
        port: config.port,
        name: config.name,
    });
}

bootstrap().catch((error: unknown) => {
    log.error('Node boot failed', { error });
    process.exit(1);
});
