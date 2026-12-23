import { sql, type QueryExecutorProvider, type RawBuilder } from 'kysely';
import { Ontology } from '@quarry/shared/domain';
import type { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { getItems } from '../items';
import { getConditions, getMatches, getPropertyJoin } from './match';

import Quicksearch = Ontology.Quicksearch;
import Reference   = Ontology.Object.Reference;

interface Result {
    hits:  Reference[];
    facet: Quicksearch.Response['facet'] | null;
}

const FACET_LIMIT = 100;



export async function quickSearch(
    trx:     QueryExecutorProvider,
    sources: OntologyStorageService.Tables,
    request: Quicksearch.Request,
): Promise<Quicksearch.Response> {

    const { text, filters, sort, page, facet } = request;

    const { live, matches, tier } = getMatches(Object.values(sources), text);
    const conditions = getConditions(filters, sources);
    const order      = getOrder(sort, text, filters, tier);

    // Only a single selected type can have property conditions, a property sort or a facet.
    let join         = sql``;
    let distribution = sql`null`;

    const first = filters[0];

    if (first?.type === 'objectType' && (filters.length > 1 || sort?.by === 'property' || facet)) {
        const source = sources[first.rids[0]];

        join = getPropertyJoin(source);

        if (facet) {
            const scope = conditions.slice(0, facet.position);
            const type  = source.objectType.properties[facet.property].type;
            const value = getFacetValue(facet, type);
            const asText = typeof facet.interval === 'number' || type === 'long' || type === 'decimal';
            const output = asText ? sql`value::text` : sql`value`;

            distribution = sql`(
                select coalesce(jsonb_agg(jsonb_build_object('value', ${output}, 'count', count)), '[]'::jsonb)
                from (
                    select ${value} as value, count(*)::int as count
                    from matches s ${join}
                    where ${sql.join(scope, sql` and `)}
                    group by 1 order by 2 desc, 1 limit ${FACET_LIMIT}
                ) bucket
            )`;
        }
    }

    const where = conditions.length ? sql`where ${sql.join(conditions, sql` and `)}` : sql``;

    const { rows: [result] } = await sql<Result>`
        with matches as (${matches}), hits as (
            select s.rid as "objectTypeRid", s.primary_key as "primaryKey"
            from matches s ${join} ${where}
            order by ${order}
            limit ${page.limit + 1} offset ${page.offset}
        )
        select coalesce((select jsonb_agg(hits) from hits), '[]'::jsonb) as hits,
               ${distribution} as facet
    `.execute(trx);

    const hits    = result.hits.slice(0, page.limit);
    const objects = await getItems(trx, sources, hits);
    const byKey: Record<string, Ontology.Object.Instance> = {};

    for (const item of objects)
        byKey[Reference.getKey(item.object)] = item;

    return {
        items:          hits.map(hit => byKey[Reference.getKey(hit)]),
        objectTypeRids: live.map(type => type.rid),
        nextOffset:     result.hits.length > page.limit ? page.offset + page.limit : null,
        facet:          result.facet ?? undefined,
    };
}



function getFacetValue(facet: NonNullable<Quicksearch.Request['facet']>, type: Ontology.Property.Type) {

    const column = sql.id('t', facet.property);

    if (typeof facet.interval === 'number')
        return sql`floor(${column}::numeric / ${facet.interval}) * ${facet.interval}::numeric`;

    if (facet.interval)
        return sql`date_trunc(${facet.interval}, ${column}::timestamp)::date::text`;

    if (type === 'date' || type === 'timestamp')
        return sql`${column}::text`;

    return column;
}



function getOrder(
    sort:    Quicksearch.Sort | undefined,
    text:    string,
    filters: Quicksearch.Filter[],
    tier:    RawBuilder<unknown>,
) {

    const fields: RawBuilder<unknown>[] = [];

    const descending = sort && 'direction' in sort && sort.direction === 'desc';
    const direction  = descending ? sql`desc` : sql`asc`;

    if (sort?.by === 'property') {
        fields.push(sql`${sql.id('t', sort.property)} ${direction} nulls last`);
    }
    else {
        if (sort?.by === 'objectType')
            fields.push(sql`s.name ${direction}`);

        if (text && (!sort || sort.by === 'relevance')) {
            fields.push(sql`${tier} asc`);

            if (filters[0]?.type === 'objectType' && filters[0].rids.length === 1)
                fields.push(sql`s.score desc`);
        }

        fields.push(sql`s.title ${direction}`);
    }

    fields.push(sql`s.rid`, sql`s.primary_key`);

    return sql.join(fields);
}
