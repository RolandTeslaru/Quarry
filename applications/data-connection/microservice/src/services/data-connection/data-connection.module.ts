import { Module } from '@nestjs/common';
import { SourceModule } from '../source/source.module';
import { SyncModule } from '../sync/sync.module';
import { DataConnectionRuntimeController } from './controllers/runtime-http.controller';
import { DataConnectionService } from './data-connection.service';

/**
 * The Data Connection application: sources and syncs. A sync runs as a Forge build — this application publishes
 * its recipe, and a job's runtime gets its connection here. Its own module holds what crosses its concepts.
 * Nothing of it is for other applications.
 */
@Module({
    imports:     [SourceModule, SyncModule],
    controllers: [
        // /api/data-connection/jobs/… for a running sync job's runtime
        DataConnectionRuntimeController,
    ],
    providers:   [DataConnectionService],
})
export class DataConnectionModule {}
