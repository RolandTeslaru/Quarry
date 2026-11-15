// Must stay first: reflect-metadata and env before anything else loads.
import './load-env';

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { System } from '@quarry/shared/server/system';
import { MainServerModule } from './main-server.module';
import { db } from '@quarry/platform-kernel/db/pool';
import { migrateAll } from '@quarry/platform-kernel/db/migrator';
import { MIGRATIONS_FOLDER } from './migrations-folder';
import { configureMainServer } from './http/main-server';

System.log.setAppName('Server');

const log = System.log.withContext('Server');

async function bootstrap(): Promise<void> {
    // The server owns migrations: the workers start after it and never migrate. Ontology's index database
    // migrates as its module starts (TabularIndexDatabase).
    await migrateAll(db(), MIGRATIONS_FOLDER);

    const app = await NestFactory.create<NestExpressApplication>(MainServerModule);

    configureMainServer(app);
    app.enableShutdownHooks();

    const port = Number(process.env.PORT ?? 4000);

    await app.listen(port);

    log.info('API listening', { port });
}

bootstrap().catch((error: unknown) => {
    log.error('API boot failed', { error });
    process.exit(1);
});
