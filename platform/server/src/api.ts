// Must stay first: reflect-metadata and env before anything else loads.
import './load-env';

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { KubesService } from '@quarry/kubes-microservice';
import { Images } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { MainServerModule } from './main-server.module';
import { db } from '@quarry/platform-kernel/db/pool';
import { migrateAll } from '@quarry/platform-kernel/db/migrator';
import { MIGRATIONS_FOLDER } from './migrations-folder';
import { configureMainServer } from './http/main-server';

System.log.setAppName('Server');

const log = System.log.withContext('Server');

async function bootstrap(): Promise<void> {
    // Ontology Storage migrates the separate index database during Nest initialization.
    await migrateAll(db(), MIGRATIONS_FOLDER);

    const app = await NestFactory.create<NestExpressApplication>(MainServerModule);

    configureMainServer(app);
    app.enableShutdownHooks();

    const port = Number(process.env.PORT ?? 4000);

    await app.listen(port);

    log.info('API listening', { port });

    const images = Images.getAll(process.env.QUARRY_IMAGE_TAG ?? Images.DEFAULT_TAG);

    // Not awaited: pulling them may take minutes.
    void app.get(KubesService).imageHolder.hold(images);
}

bootstrap().catch((error: unknown) => {
    log.error('API boot failed', { error });
    process.exit(1);
});
