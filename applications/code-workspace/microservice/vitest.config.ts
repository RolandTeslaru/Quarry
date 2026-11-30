import * as path from 'node:path';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

/**
 * Code Workspaces's tests, against a real Postgres and Redis — its module on the platform, in the test's process
 * (test/support), as the server runs it. The schema is the main server's migrations.
 * SWC compiles, so Nest's decorator metadata is emitted (esbuild doesn't).
 */
export default defineConfig({
    plugins: [swc.vite({ module: { type: 'es6' } })],
    resolve: {
        alias: [
            { find: /^@quarry\/code-workspace-microservice\/(.*)$/, replacement: path.resolve(__dirname, 'src/$1') },
            { find: /^@quarry\/catalog-microservice$/, replacement: path.resolve(__dirname, '../../catalog/microservice/src/index.ts') },
            { find: /^@quarry\/forge-microservice$/, replacement: path.resolve(__dirname, '../../forge/microservice/src/index.ts') },
            { find: /^@quarry\/os-environment-microservice$/, replacement: path.resolve(__dirname, '../../os-environment/microservice/src/index.ts') },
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
