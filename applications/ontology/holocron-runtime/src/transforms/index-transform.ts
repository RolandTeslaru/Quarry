import { DuckDBInstance } from '@duckdb/node-api';
import { Foundations, Ontology } from '@quarry/shared/domain';
import { sendEvent } from '@quarry/shared/server/stdio/stdio-server';
import { identifier, literal, scan } from '@quarry/integrations/core/duckdb';
import type { PipelineJob } from '../pipeline-job';


// The index transform (docs/design/ontology-indexer.md §6): the object type's backing dataset read through the job's
// signed input URLs, and loaded by DuckDB, in one statement, into the next version's table. The version is opened
// here, through a login that may only INSERT into it, then committed here, or aborted if anything fails. A duplicate
// or null primary key fails the load, and so the job.
export namespace IndexTransform {

    export async function run({ job, runtimeConfig, api, catalog }: PipelineJob): Promise<void> {

        const { objectTypeRid, properties } = runtimeConfig;

        const inputs           = await catalog.getSignedReadUrls(job.inputs!);   // pinned when it was claimed
        const [backingDataset] = Object.values(inputs);                          // its one input
        const urls             = backingDataset.files.map(file => file.url);

        const columns:  string[] = [];
        const selected: string[] = [];

        // Read with the dataset's schema, whose column types the properties' match (Ontology.Validation): nothing to cast.
        for (const [apiName, property] of Foundations.getEntries(properties)) {
            columns.push(identifier(apiName));
            selected.push(`${identifier(property.column)} AS ${identifier(apiName)}`);
        }

        const instance = await DuckDBInstance.create(':memory:');
        const duckdb   = await instance.connect();

        // The version's table, and a login that may only INSERT into it.
        const connection = await Ontology.API.Runtime.openIndexVersion(api, objectTypeRid);
        const dsn        = getDsn(connection);
        const table      = `holocron.${identifier(connection.schema)}.${identifier(connection.table)}`;

        try {
            // Installed in the image: a job doesn't download anything.
            await duckdb.run('LOAD postgres');
            await duckdb.run(`ATTACH ${literal(dsn)} AS holocron (TYPE postgres, SCHEMA ${literal(connection.schema)})`);

            const source = scan(backingDataset.schema!, urls);
            const insert = `INSERT INTO ${table} (${columns.join(', ')}) SELECT ${selected.join(', ')} FROM ${source}`;
            const loaded = await duckdb.runAndReadAll(insert);
            const [row]  = loaded.getRowObjectsJS();

            sendEvent({
                event:  'log',
                stream: 'stdout',
                line:   `Indexed ${row!.Count} objects`,
            });

            await Ontology.API.Runtime.commitIndexVersion(api, objectTypeRid, { inputs: job.inputs! });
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



// The tabular database's login, as libpq connection words.
function getDsn(connection: Ontology.API.Runtime.OpenIndexVersion.Response): string {
    return [
        `host=${connection.host}`,
        `port=${connection.port}`,
        `dbname=${connection.database}`,
        `user=${connection.user}`,
        `password=${connection.password}`,
    ].join(' ');
}
