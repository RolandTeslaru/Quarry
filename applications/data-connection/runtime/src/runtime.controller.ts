import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { DuckDBInstance } from '@duckdb/node-api';
import axios from 'axios';
import { DataConnection, type Dataset, Forge, Stdio } from '@quarry/shared/domain';
import { requireEnv } from '@quarry/shared/server/env';
import { CatalogHelper } from '@quarry/shared/server/runtime/catalog-helper';
import { sendEvent } from '@quarry/shared/server/stdio/stdio-server';
import { System } from '@quarry/shared/server/system';
import { findDefinition } from '@quarry/integrations/definitions';
import { SOURCE_RUNTIMES } from '@quarry/integrations/runtimes';

/** Where the copy writes its Parquet files, before they're uploaded. The trailing slash is the runtime's contract (SyncRunContext). */
const OUTPUT = '/tmp/out/';

/**
 * One sync: the job's source and credential from Data Connection, the copy to a local folder through its
 * integration, then each file uploaded through a signed URL and registered on the output's transaction — opened
 * here, and committed here with how far the copy got. The job's token is the runtime's own.
 */
@Controller()
export class RuntimeController {

    private readonly log = System.log.withContext('Run');

    @MessagePattern('run')
    public async run(@Payload() request: Forge.Runtime.Run.Request): Promise<Stdio.Payload<Forge.Runtime.Run.Response>> {
        const { job, recipe, token } = request;
        // The agent starts this image for this runtime type only.
        const { sourceRid, syncConfig } = recipe.runtimeConfig as Extract<Forge.Recipe.RuntimeConfig, { type: 'data-connection' }>;
        const [datasetRid] = Object.keys(Forge.Recipe.getDatasetOutputs(recipe)) as Dataset.Rid[];

        this.log.info(`Running ${job.rid} (attempt ${job.attempt})`);

        const api = axios.create({
            baseURL: requireEnv('QUARRY_SERVER_URL'),
            headers: { authorization: `Bearer ${token}` },
        });
        const { source, credential } = await DataConnection.API.Runtime.getConnection(api, sourceRid);
        const definition = findDefinition(source.definitionId)!;
        const Runtime = SOURCE_RUNTIMES[source.definitionId];
        const instance = await DuckDBInstance.create(':memory:');
        const setup = await instance.connect();

        // Installed in the image: a job doesn't download anything.
        await setup.run('LOAD postgres');
        setup.closeSync();

        const runtime = new Runtime(source.rid, definition.Config.parse(source.config) as never, credential as never, { duckdb: instance });

        await fs.mkdir(OUTPUT, { recursive: true });

        const catalog = new CatalogHelper(api);
        const states  = await catalog.getIncrementalStates([datasetRid]);

        await catalog.openTransactions(recipe);

        try {
            await runtime.open();

            const copied = await runtime.sync(definition.sync.Config.parse(syncConfig) as never, {
                destination: OUTPUT,
                state:       states[datasetRid],
            });

            sendEvent({ event: 'log', stream: 'stdout', line: `Copied ${copied.rowCount} rows` });

            await this.uploadFiles(catalog, datasetRid);

            await catalog.commitTransactions({ [datasetRid]: copied.state });

            return { status: 'succeeded', failure: null };
        }
        catch (error) {
            await catalog.abortTransactions();

            throw error;
        }
        finally {
            await runtime.close();
            instance.closeSync();
        }
    }

    // Every file the copy wrote, into the output's transaction.
    private async uploadFiles(catalog: CatalogHelper, datasetRid: Dataset.Rid): Promise<void> {

        for (const filename of await fs.readdir(OUTPUT))
            await catalog.uploadFile(datasetRid, path.join(OUTPUT, filename));
    }
}
