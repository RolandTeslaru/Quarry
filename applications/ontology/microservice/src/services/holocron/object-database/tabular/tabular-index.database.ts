import { Injectable, InternalServerErrorException, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import { migrateAll } from '@quarry/platform-kernel/db/migrator';
import type { Database } from '@quarry/platform-kernel/db/pool';
import { setLogin } from '@quarry/platform-kernel/db/service-logins';
import { requireEnv } from '@quarry/platform-kernel/db/table';
import { MIGRATIONS_FOLDER } from '../../../../migrations-folder';
import type { TabularDB } from './tabular-index.db';

/** The schemas this service migrates on its tabular index server, in order. */
const SCHEMAS = ['tabular_index'] as const;

// Its own pool, apart from the main database's. Created on first use, like the kernel's: tests point the URL at
// their database before then.
let instance: Kysely<TabularDB.Tables> | undefined;

const getDb = () =>
    (instance ??= new Kysely<TabularDB.Tables>({
        dialect: new PostgresDialect({
            pool: new Pool({
                connectionString: requireEnv('HOLOCRON_TABULAR_INDEX_DATABASE_URL'),
                max:              10,
            }),
        }),
    }));

/**
 * The tabular index server (postgres-ontology-index), as Holocron reaches it: on its service's own login,
 * holocron_service. Nothing here has users or library rows, so its repository runs as the service only.
 */
@Injectable()
export class TabularIndexDatabase implements OnModuleInit, OnModuleDestroy {

    /** What TabularIndexRepository's @Transactional opens its transactions on. */
    public static readonly database: Database<TabularDB.Tables> = {
        // Its pool's own login, on another server: never one of the main database's transactions.
        roles:  { user: 'holocron_service', service: null },
        asUser: () => {
            throw new InternalServerErrorException('The tabular index has no users: its repository runs as the service');
        },
        asService: (_reason, fn) => getDb().transaction().execute(fn),
    };

    /** For what Postgres refuses inside a transaction (CREATE INDEX CONCURRENTLY): the pool's connection, autocommitting. */
    public static outsideTransaction<T>(work: (db: Kysely<TabularDB.Tables>) => Promise<T>): Promise<T> {
        return work(getDb());
    }

    /** At boot, before the server listens. */
    public async onModuleInit(): Promise<void> {
        await TabularIndexDatabase.migrate();
    }

    /**
     * The server's migrations, as its owner, then holocron_service's password from its URL (dev and tests: in
     * production the infrastructure sets it). Nothing to do once they've run.
     */
    public static async migrate(): Promise<void> {
        const owner = new Kysely<unknown>({
            dialect: new PostgresDialect({
                pool: new Pool({ connectionString: requireEnv('HOLOCRON_TABULAR_INDEX_MIGRATION_URL'), max: 1 }),
            }),
        });

        try {
            await migrateAll(owner, MIGRATIONS_FOLDER, SCHEMAS);
            await setLogin(owner, 'holocron_service', requireEnv('HOLOCRON_TABULAR_INDEX_DATABASE_URL'), 'HOLOCRON_TABULAR_INDEX_DATABASE_URL');
        }
        finally {
            await owner.destroy();
        }
    }

    public async onModuleDestroy(): Promise<void> {
        await instance?.destroy();
        instance = undefined;
    }
}
