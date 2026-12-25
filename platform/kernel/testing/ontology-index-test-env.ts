import { Client, type ClientConfig } from 'pg';
import { withDatabase } from './test-env';

/** The test database on the tabular index server: dropped and created at the start of each run. Overridable, like quarry_test. */
const TEST_DATABASE = process.env.QUARRY_TEST_ONTOLOGY_INDEX_DATABASE ?? 'quarry_ontology_index_test';

if (!/^quarry_ontology_index_test\w*$/.test(TEST_DATABASE))
    throw new Error(`QUARRY_TEST_ONTOLOGY_INDEX_DATABASE must start with quarry_ontology_index_test (it's dropped every run): ${TEST_DATABASE}`);

const VARIABLES = [
    'HOLOCRON_TABULAR_INDEX_DATABASE_URL',
    'HOLOCRON_TABULAR_INDEX_MIGRATION_URL',
    'HOLOCRON_TABULAR_INDEX_READ_URL',
];

/** Points this process's tabular index URLs at the test database (after useTestEnv loaded the repo's .env). */
export function useOntologyIndexTestEnv(): void {
    for (const variable of VARIABLES) {
        const url = process.env[variable];

        if (!url)
            throw new Error(`${variable} is not set — tests need the repo's .env`);

        process.env[variable] = withDatabase(url, TEST_DATABASE);
    }

    // Jobs' logins are tried from here, not from a container.
    process.env.HOLOCRON_TABULAR_INDEX_JOB_HOST = new URL(process.env.HOLOCRON_TABULAR_INDEX_DATABASE_URL!).host;
}

/** Once per run, before any harness starts (Ontology's module migrates the database as it starts): a fresh, empty test database. */
export async function setUpOntologyIndexTestDatabase(): Promise<void> {
    useOntologyIndexTestEnv();

    const admin = new Client({ connectionString: withDatabase(process.env.HOLOCRON_TABULAR_INDEX_MIGRATION_URL!, 'postgres') });

    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${TEST_DATABASE} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${TEST_DATABASE}`);
    await admin.end();
}



export async function executeAsGenerationJob(
    login: Pick<ClientConfig, 'user' | 'password' | 'database'>,
    query: string,
): Promise<void> {

    const server = new URL(process.env.HOLOCRON_TABULAR_INDEX_DATABASE_URL!);
    const client = new Client({
        host:     server.hostname,
        port:     Number(server.port),
        database: login.database,
        user:     login.user,
        password: login.password,
    });

    await client.connect();

    try {
        await client.query(query);
    }
    finally {
        await client.end();
    }
}
