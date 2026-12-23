import * as path from 'node:path';
import { promises as fs } from 'node:fs';
import { Kysely, Migrator, sql, type Migration, type MigrationProvider } from 'kysely';
import { System } from '@quarry/shared/server/system';

const log = System.log.withContext('Migrate');

/**
 * Kysely's FileMigrationProvider imports `.js`/`.ts` and ignores `.sql`. This
 * one reads a directory in name order and executes each file whole.
 */
class SqlMigrationProvider implements MigrationProvider {

    constructor(private readonly folder: string) {}

    async getMigrations(): Promise<Record<string, Migration>> {
        const files = (await fs.readdir(this.folder))
            .filter((file) => file.endsWith('.sql'))
            .sort();

        const migrations: Record<string, Migration> = {};

        for (const file of files) {
            const text = await fs.readFile(path.join(this.folder, file), 'utf8');

            migrations[path.basename(file, '.sql')] = {
                up: async (db: Kysely<unknown>) => {
                    await sql.raw(text).execute(db);
                },
            };
        }

        return migrations;
    }
}

/**
 * One Postgres schema per service, migrated in dependency order. Each keeps
 * its own history (`<schema>.kysely_migration`), so a schema can move to its
 * own database with its migrations.
 */
export const SCHEMAS = [
    'foundations',
    'durable',
    'identity',
    'library',
    'gatekeeper',
    'keychain',
    'catalog',
    'datasets',
    'mediasets',
    'data_connection',
    'code_workspace',
    'forge',
    'lineage_explorer',
    'object_explorer',
    'constellation',
    'dossier',
    'ontology',
    'holocron',
    'ontology_storage',
    'audit',
] as const;

/**
 * Every schema from `migrationsRoot` (`<root>/<schema>/*.sql`), in order — the main server's own database by
 * default (`MIGRATIONS_FOLDER`, `SCHEMAS`). A database another service owns passes its own folder and schemas.
 */
export async function migrateAll(db: Kysely<unknown>, migrationsRoot: string, schemas: readonly string[] = SCHEMAS): Promise<void> {
    for (const schema of schemas) {
        const migrator = new Migrator({
            db,
            provider:             new SqlMigrationProvider(path.join(migrationsRoot, schema)),
            migrationTableSchema: schema,
        });

        const { error, results } = await migrator.migrateToLatest();

        for (const result of results ?? [])
            if (result.status === 'Success')
                log.info('Applied migration', {
                    schema,
                    migration: result.migrationName,
                });
            else if (result.status === 'Error')
                log.error('Migration failed', {
                    schema,
                    migration: result.migrationName,
                });

        if (error)
            throw error instanceof Error ? error : new Error(String(error));
    }
}
