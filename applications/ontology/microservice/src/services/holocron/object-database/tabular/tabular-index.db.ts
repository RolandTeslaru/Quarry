import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Ontology } from '@quarry/shared/domain';

/**
 * The tabular index server (postgres-ontology-index): the generation tables in `objects`, and nothing else. Which one
 * is live, and which one is open, are Holocron's, in the main database (holocron.generation).
 */
export namespace TabularDB {

    /** The schema every generation table lives in. */
    export const OBJECTS_SCHEMA = 'objects';

    /** What a generation table holds: an object type's objects, or a join-dataset link type's pairs. */
    export const TablePrefix = z.enum(['ot', 'lt']);
    export type  TablePrefix = z.infer<typeof TablePrefix>;

    /** How each property type is stored. */
    export const COLUMN_TYPES = {
        string:    'text',
        integer:   'integer',
        long:      'bigint',
        double:    'double precision',
        decimal:   'numeric',
        boolean:   'boolean',
        date:      'date',
        timestamp: 'timestamptz',
    } as const satisfies Record<Ontology.Property.Type, string>;

    /** A generation table: what it holds, its type's RID locator without dashes, and its generation — `ot_<uuid>_g3`. */
    export const getTableName = (prefix: TablePrefix, resourceRid: Ontology.ObjectType.Rid | Ontology.LinkType.Rid, generation: number) =>
        `${prefix}_${resourceRid.slice(resourceRid.lastIndexOf('.') + 1).replaceAll('-', '')}_g${generation}`;

    /**
     * A lookup index on one of a generation's columns: named after the column, so the indexes a table has say which
     * keys they cover. Hashed, so the name stays within Postgres's 63 characters.
     */
    export const getLookupIndexName = (tableName: string, column: Ontology.Property.ApiName) =>
        `${tableName}_k${createHash('sha1').update(column).digest('hex').slice(0, 8)}`;

    /** The role an open generation is loaded with — `load_ot_<uuid>_g3`: the generation's, whichever job asks, so commit and abort drop it. */
    export const getLoaderRoleName = (tableName: string) => `load_${tableName}`;

    /** None it reads through the query builder: the generation tables are made at run time, and reached by name. */
    export type Tables = Record<never, never>;
}
