// Must stay first: reflect-metadata and env before anything else loads.
import './load-env';

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { waitForServer } from '@quarry/shared/server/internal-api';
import { System } from '@quarry/shared/server/system';
import { OntologyMicroserviceModule } from './microservice.module';
import { useDatabaseLogin } from '@quarry/platform-kernel/db/pool';
import { requireEnv } from '@quarry/platform-kernel/db/table';
import { requestLog } from '@quarry/platform-kernel/http/request-log';
import { connectMicroserviceCalls } from '@quarry/platform-kernel/microservice/microservice-calls.module';
import { TabularIndexDatabase } from './services/holocron/tabular/tabular-index.database';

System.log.setAppName('Ontology');

const log = System.log.withContext('Ontology');

// Its own login: its system work as ontology_service, a user's transaction as ontology_user (ontology/001_initial.sql).
useDatabaseLogin({ url: requireEnv('ONTOLOGY_DATABASE_URL'), userRole: 'ontology_user' });

// Members are bootstrapped by the main server only: this service can't write identity.user.
delete process.env.QUARRY_BOOTSTRAP_ADMIN_EMAIL;

async function bootstrap(): Promise<void> {
    // The main server migrates and sets this service's login: it answers its health check after both.
    await waitForServer();

    // Holocron's tabular index store, on a server of its own: this service migrates it, the main server never connects there.
    await TabularIndexDatabase.migrate();

    const app = await NestFactory.create<NestExpressApplication>(OntologyMicroserviceModule);

    app.use(requestLog);
    app.setGlobalPrefix('api');
    app.enableShutdownHooks();
    await connectMicroserviceCalls(app, 'ontology');

    const port = Number(process.env.ONTOLOGY_PORT ?? 4060);

    await app.listen(port);

    log.info('Ontology listening', { port });
}

bootstrap().catch((error: unknown) => {
    log.error('Ontology boot failed', { error });
    process.exit(1);
});
