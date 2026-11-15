import { setUpOntologyIndexTestDatabase } from '@quarry/platform-kernel/testing/ontology-index-test-env';
import { setUpTestDatabase } from '@quarry/platform-kernel/testing/test-database';
import { MIGRATIONS_FOLDER } from '@/migrations-folder';

/** Once per run: a fresh, migrated test database, and an empty one on Holocron's index server — the server's Ontology migrates it as it starts. */
export default async function setup(): Promise<void> {
    await setUpTestDatabase(MIGRATIONS_FOLDER);
    await setUpOntologyIndexTestDatabase();
}
