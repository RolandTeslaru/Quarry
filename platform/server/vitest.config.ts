import * as path from 'node:path';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

/**
 * Unit tests sit next to their code (`src/**\/*.test.ts`); integration tests,
 * against a real Postgres and Redis, in `test/` (docs/design/testing.md).
 * SWC compiles, so Nest's decorator metadata is emitted (esbuild doesn't).
 */
export default defineConfig({
    plugins: [swc.vite({ module: { type: 'es6' } })],
    resolve: {
        alias: [
            { find: /^@\/(.*)$/,                    replacement: path.resolve(__dirname, 'src/$1') },
            { find: /^@quarry\/datasets-microservice$/, replacement: path.resolve(__dirname, '../../applications/datasets/microservice/src/index.ts') },
            { find: /^@quarry\/mediasets-microservice$/, replacement: path.resolve(__dirname, '../../applications/mediasets/microservice/src/index.ts') },
            { find: /^@quarry\/data-connection-microservice$/, replacement: path.resolve(__dirname, '../../applications/data-connection/microservice/src/index.ts') },
            { find: /^@quarry\/forge-microservice$/, replacement: path.resolve(__dirname, '../../applications/forge/microservice/src/index.ts') },
            { find: /^@quarry\/code-workspace-microservice$/, replacement: path.resolve(__dirname, '../../applications/code-workspace/microservice/src/index.ts') },
            { find: /^@quarry\/lineage-explorer-microservice$/, replacement: path.resolve(__dirname, '../../applications/lineage-explorer/microservice/src/index.ts') },
            {
                find:        /^@quarry\/object-explorer-microservice$/,
                replacement: path.resolve(__dirname, '../../applications/object-explorer/microservice/src/index.ts'),
            },
            {
                find:        /^@quarry\/constellation-microservice$/,
                replacement: path.resolve(__dirname, '../../applications/constellation/microservice/src/index.ts'),
            },
            {
                find:        /^@quarry\/dossier-microservice$/,
                replacement: path.resolve(__dirname, '../../applications/dossier/microservice/src/index.ts'),
            },
            { find: /^@quarry\/architecture-microservice$/, replacement: path.resolve(__dirname, '../../applications/architecture/microservice/src/index.ts') },
            { find: /^@quarry\/holocron-microservice$/, replacement: path.resolve(__dirname, '../../applications/holocron/microservice/src/index.ts') },
            {
                find:        /^@quarry\/ontology-semantic-microservice$/,
                replacement: path.resolve(__dirname, '../../applications/ontology-semantic/microservice/src/index.ts'),
            },
            {
                find:        /^@quarry\/ontology-kinetic-microservice$/,
                replacement: path.resolve(__dirname, '../../applications/ontology-kinetic/microservice/src/index.ts'),
            },
            {
                find:        /^@quarry\/ontology-query-microservice$/,
                replacement: path.resolve(__dirname, '../../applications/ontology-query/microservice/src/index.ts'),
            },
            {
                find:        /^@quarry\/ontology-storage-microservice$/,
                replacement: path.resolve(__dirname, '../../applications/ontology-storage/microservice/src/index.ts'),
            },
            { find: /^@quarry\/platform-kernel\/(.*)$/, replacement: path.resolve(__dirname, '../kernel/$1') },
            { find: /^@quarry\/shared\/(.*)$/,       replacement: path.resolve(__dirname, '../../libraries/shared/$1') },
            { find: /^@quarry\/gql$/, replacement: path.resolve(__dirname, '../../libraries/gql/src/index.ts') },
            { find: /^@quarry\/integrations\/(.*)$/, replacement: path.resolve(__dirname, '../../libraries/integrations/$1') },
        ],
    },
    test: {
        include:         ['src/**/*.test.ts', 'test/**/*.test.ts'],
        globalSetup:     ['test/support/global-setup.ts'],
        setupFiles:      ['test/support/env.ts'],
        fileParallelism: false,             // one test database: files run one after another
        testTimeout:     30_000,
        hookTimeout:     120_000,
    },
});
