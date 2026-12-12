import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import type { Architecture } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { SCHEMAS } from '@quarry/platform-kernel/db/migrator';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { ArchitectureDB } from './architecture.db';

import Catalog = ArchitectureDB.Catalog;

// A RID type in a check's text, `(credential_rid)::text ~~ 'ri.keychain.main.credential.%'::text`:
// the column, then the prefix.
const RID_CHECK = String.raw`(\w+)\)?(?:::text)? ~~ '(ri\.[a-z0-9.-]+\.)%'`;

/** The application database's tables, columns and references, from Postgres's catalog. Migration history left out. */
@Injectable()
export class SchemaMapRepository extends Repository<ArchitectureDB.Tables> {

    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal): Promise<Architecture.SchemaMap> {
        const schemas = [...SCHEMAS];

        const tables = await sql<Catalog.TableRow>`
            select n.nspname || '.' || c.relname as name,
                   n.nspname as schema,
                   c.relrowsecurity as has_row_level_security,
                   exists (
                       select 1
                         from pg_trigger t
                         join pg_proc p on p.oid = t.tgfoid
                         join pg_namespace pn on pn.oid = p.pronamespace
                        where t.tgrelid = c.oid and not t.tgisinternal and pn.nspname = 'audit'
                   ) as is_audited
              from pg_class c
              join pg_namespace n on n.oid = c.relnamespace
             where c.relkind in ('r', 'p') and n.nspname = any(${schemas}) and c.relname not like 'kysely%'
             order by 1
        `.execute(this.trx);

        const columns = await sql<Catalog.ColumnRow>`
            select n.nspname || '.' || c.relname as table_name,
                   a.attname as name,
                   case when t.typtype = 'd' then t.typname
                        else replace(format_type(a.atttypid, a.atttypmod), 'timestamp with time zone', 'timestamptz')
                   end as type,
                   exists (
                       select 1
                         from pg_constraint k
                        where k.conrelid = c.oid and k.contype = 'p' and a.attnum = any(k.conkey)
                   ) as is_primary_key,
                   not a.attnotnull as is_nullable
              from pg_attribute a
              join pg_class c on c.oid = a.attrelid
              join pg_namespace n on n.oid = c.relnamespace
              join pg_type t on t.oid = a.atttypid
             where c.relkind in ('r', 'p') and n.nspname = any(${schemas}) and c.relname not like 'kysely%'
               and a.attnum > 0 and not a.attisdropped
             order by 1, a.attnum
        `.execute(this.trx);

        // A table's (rid, type) key into library.resource makes its rows library resources: a subtype.
        const foreignKeys = await sql<Catalog.ForeignKeyRow>`
            select fn.nspname || '.' || fc.relname as from_table,
                   fa.attname as from_column,
                   tn.nspname || '.' || tc.relname as to_table,
                   ta.attname as to_column,
                   (k.confrelid = 'library.resource'::regclass and cardinality(k.conkey) = 2) as is_subtype
              from pg_constraint k
              join pg_class fc on fc.oid = k.conrelid
              join pg_namespace fn on fn.oid = fc.relnamespace
              join pg_class tc on tc.oid = k.confrelid
              join pg_namespace tn on tn.oid = tc.relnamespace
             cross join unnest(k.conkey, k.confkey) as u(from_attnum, to_attnum)
              join pg_attribute fa on fa.attrelid = k.conrelid and fa.attnum = u.from_attnum
              join pg_attribute ta on ta.attrelid = k.confrelid and ta.attnum = u.to_attnum
             where k.contype = 'f' and fn.nspname = any(${schemas})
             order by 1, 2
        `.execute(this.trx);

        const ridPrefixes = await sql<Catalog.RidPrefixRow>`
            select n.nspname || '.' || c.relname as table_name,
                   m[1] as column,
                   m[2] as prefix
              from pg_constraint k
              join pg_class c on c.oid = k.conrelid
              join pg_namespace n on n.oid = c.relnamespace
             cross join regexp_matches(pg_get_constraintdef(k.oid), ${RID_CHECK}, 'g') as m
             where k.contype = 'c' and n.nspname = any(${schemas})
            union
            select n.nspname || '.' || c.relname,
                   a.attname,
                   m[2]
              from pg_attribute a
              join pg_class c on c.oid = a.attrelid
              join pg_namespace n on n.oid = c.relnamespace
              join pg_constraint k on k.contypid = a.atttypid
             cross join regexp_matches(pg_get_constraintdef(k.oid), ${RID_CHECK}, 'g') as m
             where c.relkind in ('r', 'p') and n.nspname = any(${schemas}) and a.attnum > 0 and not a.attisdropped
        `.execute(this.trx);

        return ArchitectureDB.toSchemaMap({
            tables:      Catalog.TableRow.array().parse(tables.rows),
            columns:     Catalog.ColumnRow.array().parse(columns.rows),
            foreignKeys: Catalog.ForeignKeyRow.array().parse(foreignKeys.rows),
            ridPrefixes: Catalog.RidPrefixRow.array().parse(ridPrefixes.rows),
        });
    }
}
