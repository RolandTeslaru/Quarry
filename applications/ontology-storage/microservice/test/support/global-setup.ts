import { useTestEnv } from '@quarry/platform-kernel/testing/test-env';
import { setUpOntologyIndexTestDatabase } from '@quarry/platform-kernel/testing/ontology-index-test-env';

export default async function setup(): Promise<void> {

    useTestEnv();

    await setUpOntologyIndexTestDatabase();
}
