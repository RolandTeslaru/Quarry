import { z } from 'zod';
import { Dataset, Forge, Foundations, Ontology } from '@quarry/shared/domain';
import type { Table } from '@quarry/platform-kernel/db/table';

/**
 * The tabular index server's tables (postgres-ontology-index): the generation tables in `objects`, and in
 * `bookkeeping` which one is live per type and global branch. Beside the tables it points at, so a swap is one
 * local transaction.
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

    /** The role an open generation is loaded with — `load_ot_<uuid>_g3`: the generation's, whichever job asks, so commit and abort drop it. */
    export const getLoaderRoleName = (tableName: string) => `load_${tableName}`;

    export namespace Generation {
        export const Row = z.object({
            resource_rid:       z.union([Ontology.ObjectType.Rid, Ontology.LinkType.Rid]),
            branch:             Foundations.Branch,
            kind:               z.literal('tabular'),
            table_name:         z.string(),
            generation:         z.number().int().positive(),
            source_dataset_rid: Dataset.Rid,
            source_sequence:    Dataset.Sequence,
            job_rid:            Forge.Job.Rid,
            committed_at:       z.date(),
        });
        export type Row = z.infer<typeof Row>;
    }

    export interface Tables {
        'bookkeeping.index': Table<typeof Generation.Row, 'committed_at'>;
    }
}
