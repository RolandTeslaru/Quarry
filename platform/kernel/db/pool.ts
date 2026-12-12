import { Kysely, PostgresDialect, sql, type Transaction } from 'kysely';
import { Pool, types as pgTypes, type CustomTypesConfig } from 'pg';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireEnv } from './table';

const OID_INT8 = 20;

// bigint columns (sequences, row counts, byte sizes) come back as strings by
// default. Every value we store fits in a double, so parse them as numbers.
const typeParsers: CustomTypesConfig = {
    getTypeParser: ((oid: number, format?: unknown) =>
        oid === OID_INT8
            ? (value: string) => Number(value)
            : (pgTypes.getTypeParser as (o: number, f?: unknown) => unknown)(oid, format)
    ) as CustomTypesConfig['getTypeParser'],
};

let instance: Kysely<unknown> | undefined;

export const db = (): Kysely<unknown> =>
    (instance ??= new Kysely<unknown>({
        dialect: new PostgresDialect({
            pool: new Pool({
                connectionString: requireEnv('DATABASE_URL'),
                max:              20,
                types:            typeParsers,
            }),
        }),
    }));

export async function destroyPool(): Promise<void> {
    await instance?.destroy();
    instance = undefined;
}

export interface Database {

    asUser<R>(principal: Principal.User | Principal.Delegate, fn: (trx: Transaction<unknown>) => Promise<R>): Promise<R>;
    asService<R>(reason: string, fn: (trx: Transaction<unknown>) => Promise<R>): Promise<R>;
}



export const mainDatabase: Database = {

    asUser: (principal, fn) => db().transaction().execute(async (trx) => {

        const via   = principal.type === 'delegate' ? principal.via : '';
        const scope = principal.type === 'user' && principal.scope ? JSON.stringify(principal.scope) : '';

        await sql`
            select set_config('app.user_rid', ${principal.userRid}, true),
                   set_config('app.via', ${via}, true),
                   set_config('app.scope', ${scope}, true)
        `.execute(trx);

        await sql`set local role quarry_user`.execute(trx);

        return fn(trx);
    }),



    asService: (_reason, fn) => db().transaction().execute(async (trx) => {

        await sql`set local role quarry_service`.execute(trx);

        return fn(trx);
    }),
};
