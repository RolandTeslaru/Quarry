import * as path from 'node:path';
import { setUpTestDatabase } from '@quarry/platform-kernel/testing/test-database';
import { setUpOntologyIndexTestDatabase } from '@quarry/platform-kernel/testing/ontology-index-test-env';

/**
 * Once per run: a fresh test database from the main server's migrations, and an empty one on Holocron's
 * index server — Ontology's module migrates it as it starts, in each test file's harness.
 */
export default async function setup(): Promise<void> {
    await setUpTestDatabase(path.resolve(__dirname, '../../../../../platform/server/migrations'));
    await setUpOntologyIndexTestDatabase();
}
