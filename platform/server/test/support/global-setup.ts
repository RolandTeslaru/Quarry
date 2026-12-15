import { setUpOntologyIndexTestDatabase } from '@quarry/platform-kernel/testing/ontology-index-test-env';
import { setUpTestDatabase } from '@quarry/platform-kernel/testing/test-database';
import { MIGRATIONS_FOLDER } from '@/migrations-folder';

export default async function setup(): Promise<void> {
    await setUpTestDatabase(MIGRATIONS_FOLDER);
    await setUpOntologyIndexTestDatabase();
}
