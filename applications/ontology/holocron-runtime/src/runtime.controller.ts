import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { DuckDBInstance } from '@duckdb/node-api';
import axios from 'axios';
import { Forge, Ontology, type Stdio } from '@quarry/shared/domain';
import { requireEnv } from '@quarry/shared/server/env';
import { CatalogHelper } from '@quarry/shared/server/runtime/catalog-helper';
import { sendEvent } from '@quarry/shared/server/stdio/stdio-server';
import { System } from '@quarry/shared/server/system';
import { identifier, literal, scan } from '@quarry/integrations/core/duckdb';

/**
 * One object type's index (docs/design/ontology-indexer.md §6): its backing dataset read through the job's signed
 * input URLs, and loaded by DuckDB, in one statement, into the next version's table — opened here, through a login
 * that may only INSERT into it, then committed here, or aborted if anything fails. The job's token is the runtime's
 * own. A duplicate or null primary key fails the load, and so the job.
 */
@Controller()
export class RuntimeController {

    private readonly log = System.log.withContext('Run');

    @MessagePattern('run')
    public async run(@Payload() request: Forge.Runtime.Run.Request): Promise<Stdio.Payload<Forge.Runtime.Run.Response>> {
        const { job, recipe, token } = request;
        // The agent starts this image for this runtime type only.
        const { objectTypeRid, properties } = recipe.runtimeConfig as Extract<Forge.Recipe.RuntimeConfig, { type: 'holocron' }>;

        this.log.info(`Running ${job.rid} (attempt ${job.attempt})`);

        const api = axios.create({
            baseURL: requireEnv('QUARRY_SERVER_URL'),
            headers: { authorization: `Bearer ${token}` },
        });
        const catalog = new CatalogHelper(api);
        const inputs = await catalog.getSignedReadUrls(job.inputs!);   // pinned when it was claimed
        const [backingDataset] = Object.values(inputs);                // its one input

        const urls: string[] = [];
        const columns: string[] = [];
        const selected: string[] = [];

        for (const file of backingDataset.files)
            urls.push(file.url);

        // Read with the dataset's schema, whose column types the properties' match (Ontology.Validation): nothing to cast.
        for (const apiName of Object.keys(properties)) {
            columns.push(identifier(apiName));
            selected.push(`${identifier(properties[apiName].column)} AS ${identifier(apiName)}`);
        }

        const instance = await DuckDBInstance.create(':memory:');
        const duckdb = await instance.connect();

        // The version's table, and a login that may only INSERT into it.
        const connection = await Ontology.API.Runtime.openIndexVersion(api, objectTypeRid);
        const dsn = `host=${connection.host} port=${connection.port} dbname=${connection.database} user=${connection.user} password=${connection.password}`;
        const table = `holocron.${identifier(connection.schema)}.${identifier(connection.table)}`;

        try {
            // Installed in the image: a job doesn't download anything.
            await duckdb.run('LOAD postgres');
            await duckdb.run(`ATTACH ${literal(dsn)} AS holocron (TYPE postgres, SCHEMA ${literal(connection.schema)})`);

            const loaded = await duckdb.runAndReadAll(`INSERT INTO ${table} (${columns.join(', ')}) SELECT ${selected.join(', ')} FROM ${scan(backingDataset.schema!, urls)}`);

            sendEvent({ event: 'log', stream: 'stdout', line: `Indexed ${loaded.getRowObjectsJS()[0]!.Count} objects` });

            await Ontology.API.Runtime.commitIndexVersion(api, objectTypeRid, { inputs: job.inputs! });

            return { status: 'succeeded', failure: null };
        }
        catch (error) {
            await Ontology.API.Runtime.abortIndexVersion(api, objectTypeRid);

            throw error;
        }
        finally {
            duckdb.closeSync();
            instance.closeSync();
        }
    }
}
