import * as path from 'node:path';
import { setUpTestDatabase } from '@quarry/platform-kernel/testing/test-database';

export default async function setup(): Promise<void> {
    await setUpTestDatabase(path.resolve(__dirname, '../../../../../platform/server/migrations'));
}
