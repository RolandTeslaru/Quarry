import { sql, type QueryExecutorProvider, type RawBuilder } from 'kysely';
import { Ontology } from '@quarry/shared/domain';
import type { OntologyStorageService } from '@quarry/ontology-storage-microservice';

import ObjectType = Ontology.ObjectType;
import Reference  = Ontology.Object.Reference;
import Instance   = Ontology.Object.Instance;



export function getKeys(objects: Iterable<Reference>) {

    const keys: Record<ObjectType.Rid, Set<Reference['primaryKey']>> = {};

    for (const { objectTypeRid, primaryKey } of objects) {
        keys[objectTypeRid] ??= new Set();
        keys[objectTypeRid].add(primaryKey);
    }

    return keys;
}



export async function getItems(
    trx:     QueryExecutorProvider,
    tables:  OntologyStorageService.Tables,
    objects: Iterable<Reference>,
): Promise<Instance[]> {

    const queries: RawBuilder<Instance>[] = [];

    for (const [rid, keys] of Object.entries(getKeys(objects))) {
        const source = tables[rid];

        if (!source)
            continue;

        const { primaryKey, titleProperty, properties } = source.objectType;
        const key     = sql`${sql.id(primaryKey)}::text`;
        const columns = Object.keys(properties).map(name => sql.id(name));

        queries.push(sql`
            select jsonb_build_object('objectTypeRid', ${rid}::text, 'primaryKey', ${key}) as object,
                   coalesce(nullif(${sql.id(titleProperty)}::text, ''), ${key}) as title,
                   ${getProperties(properties)} as properties
            from (
                select ${sql.join(columns)} from ${source.table} where ${key} = any(${[...keys]})
            ) t
        `);
    }

    if (!queries.length)
        return [];

    const query = sql.join<Instance>(queries, sql` union all `);

    return (await query.execute(trx)).rows;
}



function getProperties(properties: ObjectType['properties']) {

    const fields: RawBuilder<unknown>[] = [];

    // Preserve the precision of PostgreSQL bigint and numeric in JSON.
    for (const [column, property] of Object.entries(properties)) {
        if (property.type === 'long' || property.type === 'decimal')
            fields.push(sql`jsonb_build_object(${column}::text, ${sql.id(column)}::text)`);
    }

    return sql.join([sql`to_jsonb(t.*)`, ...fields], sql` || `);
}
