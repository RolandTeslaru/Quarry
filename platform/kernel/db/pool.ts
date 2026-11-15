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

// One pool for the whole server, on the owner's login. Every schema's database
// module is a typed view over it; each transaction switches to its module's roles.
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

/**
 * The roles a schema's transactions switch to (foundations.create_service_roles): an application's
 * `<schema>_user` and `<schema>_service`, so Postgres keeps each application to its own schema. The
 * platform's: `main_user` for users, and the owner itself for its own work.
 */
export interface DatabaseRoles {
    readonly user:    string;
    readonly service: string | null;
}

export const PLATFORM_ROLES: DatabaseRoles = { user: 'main_user', service: null };

/** What a schema's database module offers: transactions typed against its tables. */
export interface Database<T> {
    readonly roles: DatabaseRoles;
    /** A user, or a delegate acting for one. */
    asUser<R>(principal: Principal.User | Principal.Delegate, fn: (trx: Transaction<T>) => Promise<R>): Promise<R>;
    asService<R>(reason: string, fn: (trx: Transaction<T>) => Promise<R>): Promise<R>;
}

/**
 * Builds a schema's database module. A user's (or delegate's) transaction runs as its user role with
 * `app.user_rid` set — a member of `quarry_user`, so every table's row-level security applies; the policies
 * ask Gatekeeper's rank function for that user (gatekeeper/001_initial.sql), capped by `app.scope`, the
 * token's scope, when it has one. `app.via` names a delegate's job, for logs. A service transaction runs as
 * its service role — its schema's rows whole, nothing elsewhere — or, for the platform's, as the owner.
 */
export function defineDatabase<T>(roles: DatabaseRoles = PLATFORM_ROLES): Database<T> {
    return {
        roles,

        asUser: (principal, fn) =>
            db().transaction().execute(async (trx) => {
                const via = principal.type === 'delegate' ? principal.via : '';
                const scope = principal.type === 'user' && principal.scope ? JSON.stringify(principal.scope) : '';

                await sql`select set_config('app.user_rid', ${principal.userRid}, true), set_config('app.via', ${via}, true), set_config('app.scope', ${scope}, true)`.execute(trx);
                await sql`set local role ${sql.id(roles.user)}`.execute(trx);

                return fn(trx as unknown as Transaction<T>);
            }),

        asService: (_reason, fn) =>
            db().transaction().execute(async (trx) => {
                if (roles.service)
                    await sql`set local role ${sql.id(roles.service)}`.execute(trx);

                return fn(trx as unknown as Transaction<T>);
            }),
    };
}
