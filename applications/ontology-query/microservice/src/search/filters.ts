import { sql, type QueryExecutorProvider } from 'kysely';
import { Ontology } from '@quarry/shared/domain';
import type { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { getConditions, getMatches, getPropertyJoin } from './match';

import Quicksearch = Ontology.Quicksearch;

const VALUE_LIMIT = 100;



export async function getFilterCounts(
    trx:     QueryExecutorProvider,
    sources: OntologyStorageService.Tables,
    request: Quicksearch.FilterCounts.Request,
): Promise<Quicksearch.FilterCounts.Response> {

    const { text, filters } = request;

    const { matches } = getMatches(Object.values(sources), text);

    const first  = filters[0];
    const counts = [sql`count(*)::int`];

    let from       = sql`(${matches}) s`;
    let conditions = getConditions(filters, sources);

    if (first?.type === 'objectType' && filters.length > 1) {
        const source = sources[first.rids[0]];

        if (text) {
            from = sql`${from} ${getPropertyJoin(source)}`;
        }
        else {
            // The live table is the entire population after the type step.
            counts.unshift(sql`(select count(*)::int from ${from})`);
            from = sql`${source.table} t`;
            conditions = conditions.slice(1);
        }
    }

    for (const index of conditions.keys()) {
        const prefix = sql.join(conditions.slice(0, index + 1), sql` and `);

        counts.push(sql`count(*) filter (where ${prefix})::int`);
    }

    const { rows: [result] } = await sql<{ counts: number[] }>`
        select array[${sql.join(counts)}] as counts
        from ${from}
    `.execute(trx);

    return {
        steps: filters.map((_, index) => ({
            before: result.counts[index],
            after:  result.counts[index + 1],
        })),
    };
}



export async function getFilterValues(
    trx:     QueryExecutorProvider,
    sources: OntologyStorageService.Tables,
    source:  OntologyStorageService.Table,
    request: Quicksearch.FilterValues.Request,
): Promise<Quicksearch.FilterValues.Response> {

    const { text, filters, property } = request;

    const column = sql.id('t', property);
    const type   = source.objectType.properties[property].type;
    const value  = type === 'long' || type === 'decimal' ? sql`value::text` : sql`value`;

    // The live table already scopes the first, object-type filter.
    const conditions = getConditions(filters, sources).slice(1);
    conditions.push(sql`${column} is not null`);

    if (text) {
        const { matches } = getMatches([source], text);
        const key = sql.id('t', source.objectType.primaryKey);

        conditions.push(sql`${key}::text in (select primary_key from (${matches}) s)`);
    }

    const { rows } = await sql<{ value: NonNullable<Ontology.Property.Value> }>`
        select to_jsonb(${value}) as value
        from (
            select distinct ${column} as value
            from ${source.table} t
            where ${sql.join(conditions, sql` and `)}
            order by 1
            limit ${VALUE_LIMIT}
        ) choices
    `.execute(trx);

    return {
        values: rows.map(row => row.value),
    };
}
