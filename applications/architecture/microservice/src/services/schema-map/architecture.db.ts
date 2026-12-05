import { z } from 'zod';
import { Architecture } from '@quarry/shared/domain';
import { defineDatabase } from '@quarry/platform-kernel/db/pool';

import SchemaMap = Architecture.SchemaMap;

/** Postgres's catalog, read on the platform's roles: no schema of its own, and every role may read the catalog. */
export namespace ArchitectureDB {

    export namespace Catalog {

        export const TableRow = z.object({
            name:                   SchemaMap.TableName,
            schema:                 z.string(),
            has_row_level_security: z.boolean(),
            is_audited:             z.boolean(),
        });
        export type TableRow = z.infer<typeof TableRow>;

        export const ColumnRow = z.object({
            table_name:     SchemaMap.TableName,
            name:           z.string(),
            type:           z.string(),
            is_primary_key: z.boolean(),
            is_nullable:    z.boolean(),
        });
        export type ColumnRow = z.infer<typeof ColumnRow>;

        export const ForeignKeyRow = z.object({
            from_table:  SchemaMap.TableName,
            from_column: z.string(),
            to_table:    SchemaMap.TableName,
            to_column:   z.string(),
            is_subtype:  z.boolean(),
        });
        export type ForeignKeyRow = z.infer<typeof ForeignKeyRow>;

        /** One RID type a column is held to (`ri.catalog.main.dataset.`), by a check on it or by its domain. */
        export const RidPrefixRow = z.object({
            table_name: SchemaMap.TableName,
            column:     z.string(),
            prefix:     z.string(),
        });
        export type RidPrefixRow = z.infer<typeof RidPrefixRow>;
    }

    export interface Catalog {
        tables:      Catalog.TableRow[];
        columns:     Catalog.ColumnRow[];
        foreignKeys: Catalog.ForeignKeyRow[];
        ridPrefixes: Catalog.RidPrefixRow[];
    }

    export function toSchemaMap(catalog: Catalog): Architecture.SchemaMap {
        const tables: Record<SchemaMap.TableName, SchemaMap.Table> = {};

        for (const row of catalog.tables) {
            tables[row.name] = {
                name:                row.name,
                schema:              row.schema,
                columns:             [],
                hasRowLevelSecurity: row.has_row_level_security,
                isAudited:           row.is_audited,
            };
        }

        for (const row of catalog.columns) {
            tables[row.table_name].columns.push({
                name:         row.name,
                type:         row.type,
                isPrimaryKey: row.is_primary_key,
                isNullable:   row.is_nullable,
            });
        }

        const references: SchemaMap.Reference[] = [];

        for (const row of catalog.foreignKeys) {
            references.push({
                kind: row.is_subtype ? 'subtype' : 'foreign-key',
                from: {
                    table:  row.from_table,
                    column: row.from_column,
                },
                to: {
                    table:  row.to_table,
                    column: row.to_column,
                },
            });
        }

        references.push(...getRidReferences(catalog, tables));

        return SchemaMap.Schema.parse({ tables, references });
    }

    /**
     * A RID type's table is the one whose single-column primary key is held to it. A column held to that type
     * points there, unless it's that key itself or a foreign key already does.
     */
    function getRidReferences(catalog: Catalog, tables: Record<SchemaMap.TableName, SchemaMap.Table>): SchemaMap.Reference[] {
        const owners: Record<string, SchemaMap.Reference.End> = {};

        for (const row of catalog.ridPrefixes) {
            const keys = tables[row.table_name].columns.filter((column) => column.isPrimaryKey);

            if (keys.length === 1 && keys[0].name === row.column) {
                owners[row.prefix] = {
                    table:  row.table_name,
                    column: row.column,
                };
            }
        }

        const foreignKeyTargets = new Set(
            catalog.foreignKeys.map((row) => `${row.from_table}.${row.from_column}>${row.to_table}`),
        );
        const references: SchemaMap.Reference[] = [];

        for (const row of catalog.ridPrefixes) {
            const owner = owners[row.prefix];

            if (!owner)
                continue;

            if (owner.table === row.table_name && owner.column === row.column)
                continue;

            if (foreignKeyTargets.has(`${row.table_name}.${row.column}>${owner.table}`))
                continue;

            references.push({
                kind: 'rid',
                from: {
                    table:  row.table_name,
                    column: row.column,
                },
                to: owner,
            });
        }

        return references;
    }

    export const database = defineDatabase<Record<string, never>>();
}
