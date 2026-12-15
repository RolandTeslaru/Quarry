import { createHash } from 'node:crypto';
import { Foundations, type Ontology } from '@quarry/shared/domain';

// Generation records live on the workspace connection. This database holds only their physical tables.
export namespace TabularDB {

    export const OBJECTS_SCHEMA = 'objects';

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



    export function getTableName(
        resourceRid: Ontology.ObjectType.Rid | Ontology.LinkType.Rid,
        generation:  number,
    ): string {

        const { type, locator } = Foundations.Rid.parse(resourceRid);

        const prefix = type === 'object-type' ? 'ot' : 'lt';
        const uuid   = locator.replaceAll('-', '');

        return `${prefix}_${uuid}_g${generation}`;
    }



    // Keep the index name within PostgreSQL's 63-byte limit.
    export const getLookupIndexName = (tableName: string, column: Ontology.Property.ApiName) =>
        `${tableName}_k${createHash('sha1').update(column).digest('hex').slice(0, 8)}`;



    export const getLoaderRoleName = (tableName: string) => `load_${tableName}`;



    // Generation tables are created dynamically.
    export type Tables = Record<never, never>;
}
