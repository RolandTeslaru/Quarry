import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import { migrateAll } from '@quarry/platform-kernel/db/migrator';
import { transactionPlugin } from '@quarry/platform-kernel/db/transactional';
import { setLogin } from '@quarry/platform-kernel/db/service-logins';
import { requireEnv } from '@quarry/platform-kernel/db/table';
import { MIGRATIONS_FOLDER } from '../../migrations-folder';

const SCHEMAS = ['tabular_index'] as const;

// Its own pool, apart from the main database's. Created on first use, like the kernel's: tests point the URL at
// their database before then.
let instance: Kysely<unknown> | undefined;

const getDb = () =>
    (instance ??= new Kysely<unknown>({
        dialect: new PostgresDialect({
            pool: new Pool({
                connectionString: requireEnv('HOLOCRON_TABULAR_INDEX_DATABASE_URL'),
                max:              10,
            }),
        }),
    }));

@Injectable()
export class TabularDatabase implements OnModuleInit, OnModuleDestroy {

    public static readonly connectionName = 'holocron-tabular-index';
    public static readonly transactions   = transactionPlugin(getDb, TabularDatabase.connectionName);



    // PostgreSQL forbids CREATE INDEX CONCURRENTLY inside a transaction.
    public static outsideTransaction<T>(work: (db: Kysely<unknown>) => Promise<T>): Promise<T> {
        return work(getDb());
    }



    public async onModuleInit(): Promise<void> {
        await TabularDatabase.migrate();
    }



    public static async migrate(): Promise<void> {
        const owner = new Kysely<unknown>({
            dialect: new PostgresDialect({
                pool: new Pool({
                    connectionString: requireEnv('HOLOCRON_TABULAR_INDEX_MIGRATION_URL'),
                    max:              1,
                }),
            }),
        });

        try {
            await migrateAll(owner, MIGRATIONS_FOLDER, SCHEMAS);
            await setLogin(
                owner,
                'holocron_service',
                requireEnv('HOLOCRON_TABULAR_INDEX_DATABASE_URL'),
                'HOLOCRON_TABULAR_INDEX_DATABASE_URL',
            );

            // Ontology Query's login: it can read every table and change none.
            await setLogin(
                owner,
                'wayfinder_reader',
                requireEnv('HOLOCRON_TABULAR_INDEX_READ_URL'),
                'HOLOCRON_TABULAR_INDEX_READ_URL',
            );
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
