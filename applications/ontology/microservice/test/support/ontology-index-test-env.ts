import { Client } from 'pg';
import { withDatabase } from '@quarry/platform-kernel/testing/test-env';

/** The test database on the tabular index server: dropped and created at the start of each run. Overridable, like quarry_test. */
const TEST_DATABASE = process.env.QUARRY_TEST_ONTOLOGY_INDEX_DATABASE ?? 'quarry_ontology_index_test';

if (!/^quarry_ontology_index_test\w*$/.test(TEST_DATABASE))
    throw new Error(`QUARRY_TEST_ONTOLOGY_INDEX_DATABASE must start with quarry_ontology_index_test (it's dropped every run): ${TEST_DATABASE}`);

/** Points this process's tabular index URLs at the test database (after useTestEnv loaded the repo's .env). */
export function useOntologyIndexTestEnv(): void {
    for (const variable of ['HOLOCRON_TABULAR_INDEX_DATABASE_URL', 'HOLOCRON_TABULAR_INDEX_MIGRATION_URL']) {
        const url = process.env[variable];

        if (!url)
            throw new Error(`${variable} is not set — tests need the repo's .env`);

        process.env[variable] = withDatabase(url, TEST_DATABASE);
    }

    // Jobs' logins are tried from here, not from a container.
    process.env.HOLOCRON_TABULAR_INDEX_JOB_HOST = 'localhost:5433';
}

/** Once per run, before the service starts (it migrates the database at boot): a fresh, empty test database. */
export async function setUpOntologyIndexTestDatabase(): Promise<void> {
    useOntologyIndexTestEnv();

    const admin = new Client({ connectionString: withDatabase(process.env.HOLOCRON_TABULAR_INDEX_MIGRATION_URL!, 'postgres') });

    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${TEST_DATABASE} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${TEST_DATABASE}`);
    await admin.end();
}
