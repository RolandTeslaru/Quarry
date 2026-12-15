import * as path from 'node:path';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    plugins: [swc.vite({ module: { type: 'es6' } })],
    resolve: {
        alias: [
            {
                find:        /^@quarry\/ontology-kinetic-microservice$/,
                replacement: path.resolve(__dirname, 'src/index.ts'),
            },
            {
                find:        /^@quarry\/ontology-semantic-microservice$/,
                replacement: path.resolve(__dirname, '../../ontology-semantic/microservice/src/index.ts'),
            },
            { find: /^@quarry\/holocron-microservice$/, replacement: path.resolve(__dirname, '../../holocron/microservice/src/index.ts') },
            { find: /^@quarry\/datasets-microservice$/, replacement: path.resolve(__dirname, '../../datasets/microservice/src/index.ts') },
            {
                find:        /^@quarry\/ontology-storage-microservice$/,
                replacement: path.resolve(__dirname, '../../ontology-storage/microservice/src/index.ts'),
            },
            { find: /^@quarry\/platform-kernel\/(.*)$/, replacement: path.resolve(__dirname, '../../../platform/kernel/$1') },
            { find: /^@quarry\/shared\/(.*)$/,          replacement: path.resolve(__dirname, '../../../libraries/shared/$1') },
            { find: /^@quarry\/integrations\/(.*)$/,    replacement: path.resolve(__dirname, '../../../libraries/integrations/$1') },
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
