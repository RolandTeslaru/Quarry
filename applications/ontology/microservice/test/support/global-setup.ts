import { type ChildProcess, spawn } from 'node:child_process';
import { createServer, type AddressInfo } from 'node:net';
import * as path from 'node:path';
import type { TestProject } from 'vitest/node';
import { setUpTestDatabase } from '@quarry/platform-kernel/testing/test-database';
import { setUpOntologyIndexTestDatabase } from './ontology-index-test-env';

const BOOT_MS = 90_000;

const ROOT = path.resolve(__dirname, '../../../../..');

declare module 'vitest' {
    export interface ProvidedContext {
        serverUrl:  string;
        catalogUrl: string;
    }
}

/**
 * Once per run: a fresh test database from the main server's migrations, then the main server, Catalog —
 * what this service's calls reach — and this service as processes, so the end-to-end tests reach it
 * through the proxy, as browsers do.
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
    await setUpTestDatabase(path.join(ROOT, 'platform/server/migrations'));
    await setUpOntologyIndexTestDatabase();

    const [serverPort, catalogPort, servicePort] = [await getFreePort(), await getFreePort(), await getFreePort()];
    const serverUrl = `http://127.0.0.1:${serverPort}`;
    const catalogUrl = `http://127.0.0.1:${catalogPort}`;
    const serviceUrl = `http://127.0.0.1:${servicePort}`;

    const server = await start('main server', 'platform/server', 'src/api.ts', { PORT: String(serverPort), CATALOG_URL: catalogUrl, ONTOLOGY_URL: serviceUrl }, 'API listening');
    const catalog = await start('Catalog', 'applications/catalog/microservice', 'src/main.ts', { QUARRY_SERVER_URL: serverUrl, CATALOG_PORT: String(catalogPort) }, 'Catalog listening');
    const service = await start('Ontology', 'applications/ontology/microservice', 'src/main.ts', { QUARRY_SERVER_URL: serverUrl, ONTOLOGY_PORT: String(servicePort) }, 'Ontology listening');

    project.provide('serverUrl', serverUrl);
    project.provide('catalogUrl', catalogUrl);

    return async () => {
        service.kill('SIGTERM');
        catalog.kill('SIGTERM');
        server.kill('SIGTERM');
    };
}

/** A package's entrypoint under ts-node, on the test database and Redis (setUpTestDatabase set them), once it says it's up. */
async function start(name: string, pkg: string, entrypoint: string, env: Record<string, string>, ready: string): Promise<ChildProcess> {
    let output = '';

    const child = spawn('npx', ['ts-node', '-r', 'tsconfig-paths/register', entrypoint], {
        cwd:   path.join(ROOT, pkg),
        env:   { ...process.env, ...env, NO_COLOR: '1' },
        stdio: ['ignore', 'pipe', 'pipe'],
    });

    await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`${name} didn't start in ${BOOT_MS}ms:\n${output}`)), BOOT_MS);

        const onOutput = (chunk: Buffer) => {
            output += chunk.toString();

            if (output.includes(ready)) {
                clearTimeout(timeout);
                resolve();
            }
        };

        child.stdout.on('data', onOutput);
        child.stderr.on('data', onOutput);
        child.once('exit', (code) => {
            clearTimeout(timeout);
            reject(new Error(`${name} exited (${code}):\n${output}`));
        });
    });

    return child;
}

function getFreePort(): Promise<number> {
    return new Promise((resolve, reject) => {
        const server = createServer();

        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address() as AddressInfo;

            server.close(() => resolve(port));
        });
    });
}
