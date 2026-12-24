import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import { transactionPlugin } from '@quarry/platform-kernel/db/transactional';
import { requireEnv } from '@quarry/platform-kernel/db/table';

// Every transaction reads one snapshot, for ten seconds at most.
const SETTINGS = [
    '-c default_transaction_read_only=on',
    '-c default_transaction_isolation=repeatable\\ read',
    '-c statement_timeout=10000',
    '-c search_path=pg_catalog,public,pdb',
].join(' ');

// Created on first use: tests point the URL at their database before then.
let instance: Kysely<unknown> | undefined;

const getDb = () =>
    (instance ??= new Kysely<unknown>({
        dialect: new PostgresDialect({
            pool: new Pool({
                connectionString: requireEnv('HOLOCRON_TABULAR_INDEX_READ_URL'),
                options:          SETTINGS,
                max:              10,
            }),
        }),
    }));

// Ontology Storage's index server, through a login that can only read.
@Injectable()
export class ObjectDatabase implements OnModuleDestroy {

    public static readonly connectionName = 'ontology-objects';
    public static readonly transactions   = transactionPlugin(getDb, ObjectDatabase.connectionName);



    public async onModuleDestroy(): Promise<void> {
        await instance?.destroy();
        instance = undefined;
    }
}
