import { globSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../../../..');

const IMPORT = /(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g;

const APPLICATIONS = [
    'datasets',
    'mediasets',
    'data-connection',
    'forge',
    'code-workspace',
    'lineage-explorer',
    'object-explorer',
    'constellation',
    'dossier',
    'architecture',
    'ontology-semantic',
    'ontology-kinetic',
    'ontology-query',
    'ontology-storage',
    'holocron',
];

/** Every import of the package's TypeScript files that matches, as `file → import`. */
function getImports(pkg: string, forbidden: RegExp): string[] {
    const found: string[] = [];

    for (const file of globSync('**/*.ts', { cwd: path.join(ROOT, pkg), exclude: (name) => name === 'node_modules' || name === 'dist' })) {
        for (const [, specifier] of readFileSync(path.join(ROOT, pkg, file), 'utf8').matchAll(IMPORT))
            if (forbidden.test(specifier))
                found.push(`${pkg}/${file} → ${specifier}`);
    }

    return found;
}

/** Another application's insides: anything past its entry (`@quarry/forge-microservice/…`), or its folder by path. */
const insidesOf = (application: string): string =>
    `^@quarry\\/${application}-microservice\\/|applications\\/${application}\\/microservice\\/`;

/**
 * The packages' direction: the kernel is imported by the server and every application and imports none of
 * them. An application reaches another only through its entry (src/index.ts: its module and its one way
 * in), never the server; the server reaches each application the same way.
 */
describe('package boundaries', () => {

    it("the kernel imports no server or application — and no `@/`, which would resolve into its importer's package", () => {
        expect(getImports('platform/kernel', /^@\/|^@quarry\/(platform-server|[a-z-]+-microservice)\b|\/(platform\/server|applications)\//)).toEqual([]);
    });

    it("an application imports nothing of the server's, and another application only through its entry", () => {
        for (const application of APPLICATIONS) {
            const others = APPLICATIONS.filter((other) => other !== application).map(insidesOf).join('|');

            expect(getImports(`applications/${application}/microservice/src`, new RegExp(`^@\\/|^@quarry\\/platform-server\\b|platform\\/server\\/src\\/|${others}`))).toEqual([]);
        }
    });

    it("an application's tests reach another application only through its entry — but Forge's, which write real Parquet with the Datasets DuckDB client", () => {
        for (const application of APPLICATIONS) {
            const others = APPLICATIONS.filter((other) => other !== application && !(application === 'forge' && other === 'datasets')).map(insidesOf).join('|');

            expect(getImports(`applications/${application}/microservice/test`, new RegExp(`^@\\/|^@quarry\\/platform-server\\b|platform\\/server\\/src\\/|${others}`))).toEqual([]);
        }
    });

    it("an application's code imports itself by relative path: it compiles under every importer's paths, which map only its entry", () => {
        for (const application of APPLICATIONS)
            expect(getImports(`applications/${application}/microservice/src`, new RegExp(`^@quarry\\/${application}-microservice\\b`))).toEqual([]);
    });

    it('the server reaches each application only through its entry', () => {
        expect(getImports('platform/server/src', new RegExp(APPLICATIONS.map(insidesOf).join('|')))).toEqual([]);
    });
});
