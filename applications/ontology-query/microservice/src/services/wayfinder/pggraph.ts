import { sql, type QueryExecutorProvider, type RawBuilder } from 'kysely';
import { gql, type GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import type { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { getKeys } from '../../items';

import ObjectType = Ontology.ObjectType;
import Reference  = Ontology.Object.Reference;
import Instance   = Ontology.Object.Instance;

const MAX_LINKS = 2_000;

export interface Graph {
    trx:    QueryExecutorProvider;
    labels: Record<ObjectType.Rid, string>;
    tables: OntologyStorageService.Tables;
}

export interface Segment {
    source: string;
    target: string;
    path:   GQL.Path;
}

export interface Pattern {
    keys:     Set<Ontology.Object.PK>;
    segments: Segment[];
    filters?: Record<string, GQL.Expression.Predicate[]>;
}

interface Node {
    _id: {
        id: Ontology.Object.PK;
    };
}

export type Match = Record<string, Node>;



function compile(query: GQL.Query) {

    const { text, parameters } = query.compile('pggraph');

    return {
        text,
        params: Object.fromEntries(parameters.map((value, index) => [`p${index + 1}`, value])),
    };
}



export function identifiers(variable: string, keys: Set<Ontology.Object.PK>) {

    const id     = gql.fn.elementId(variable);
    const values = [...keys];

    if (values.length === 1)
        return gql.compare(id, '=', values[0]);

    return gql.inList(id, values);
}



// An exact source ID uses pgGraph's adjacency lookup. A named path scans the entire source label.
function match(pattern: Pattern, index: number, hydrate: boolean) {

    const { keys, segments, filters } = pattern;

    const calls: RawBuilder<unknown>[] = [];
    const rows:  RawBuilder<unknown>[] = [];

    const ids: Record<string, RawBuilder<unknown>> = { n0: sql`origin.id` };

    for (const [position, { path, source, target }] of segments.entries()) {
        let query = gql.match(path)
            .where(gql.fn.elementId(source), '=', gql.parameter('sourceId'))
            .return([source, target]);

        if (!position && filters?.[source])
            for (const condition of filters[source])
                query = query.where(condition);

        if (filters?.[target])
            for (const condition of filters[target])
                query = query.where(condition);

        if (position === segments.length - 1 && !hydrate)
            query = query.limit(MAX_LINKS + 1);

        const { text, params } = compile(query);
        const alias            = sql.id(`step${position}`);
        const row              = sql`${alias}.row`;

        calls.push(sql`
            cross join lateral graph.gql(
                ${text}, ${JSON.stringify(params)}::jsonb || jsonb_build_object('sourceId', ${ids[source]}), ${hydrate}
            ) ${alias}
        `);

        rows.push(row);
        ids[target] = sql`${row} -> ${target}::text -> '_id' ->> 'id'`;
    }

    return sql`
        select ${index}::int as pattern, ${sql.join(rows, sql` || `)} as row
        from unnest(${[...keys]}::text[]) as origin(id)
        ${sql.join(calls, sql` `)}
    `;
}



export async function getMatches(
    graph:      Graph,
    patterns:   Pattern[],
    predicates: RawBuilder<unknown>[] = [],
) {

    type Result = {
        pattern: number;
        row:     Match;
    };

    const branches = patterns.map((pattern, index) => match(pattern, index, predicates.length > 0));

    if (!branches.length)
        return {
            rows:    [],
            partial: false,
        };

    let where = sql``;

    if (predicates.length)
        where = sql`where ${sql.join(predicates, sql` and `)}`;

    const { rows } = await sql<Result>`
        select * from (${sql.join(branches, sql` union all `)}) result
        ${where}
        limit ${MAX_LINKS + 1}
    `.execute(graph.trx);

    return {
        rows:    rows.slice(0, MAX_LINKS),
        partial: rows.length > MAX_LINKS,
    };
}



function* getObjectQueries(graph: Graph, references: Iterable<Reference>) {

    for (const [rid, keys] of Object.entries(getKeys(references))) {
        const label = graph.labels[rid];

        if (!label)
            continue;

        const query = gql.match(path => path.node('n', label))
            .where(gql.fn.elementId('n'), '=', gql.parameter('sourceId'))
            .limit(1);

        yield {
            rid,
            keys:       [...keys],
            objectType: graph.tables[rid].objectType,
            query,
        };
    }
}



export async function getObjectMetas(graph: Graph, references: Iterable<Reference>): Promise<Ontology.Object.Meta[]> {

    const queries = getObjectQueries(graph, references);

    const requests = Array.from(queries, ({ rid, keys, objectType, query }) => {
        const title      = gql.ref('n', objectType.titleProperty);
        const projection = query.return(gql.as(title, 'caption'));

        return {
            rid,
            keys,
            text: compile(projection).text,
        };
    });

    if (!requests.length)
        return [];

    const { rows } = await sql<Ontology.Object.Meta>`
        select jsonb_build_object('objectTypeRid', q.rid, 'primaryKey', origin.id) as object,
               coalesce(nullif(result.row ->> 'caption', ''), origin.id) as title
        from jsonb_to_recordset(${JSON.stringify(requests)}::jsonb) as q(text text, keys text[], rid text)
        cross join lateral unnest(q.keys) origin(id)
        cross join lateral graph.gql(q.text, jsonb_build_object('sourceId', origin.id), false) result
    `.execute(graph.trx);

    return rows;
}



export async function getObjects(graph: Graph, references: Iterable<Reference>): Promise<Instance[]> {

    const queries = getObjectQueries(graph, references);

    const requests = Array.from(queries, ({ rid, keys, objectType, query }) => {
        const { properties, titleProperty } = objectType;
        const exact: string[] = [];

        for (const [name, property] of Object.entries(properties))
            if (property.type === 'long' || property.type === 'decimal')
                exact.push(name);

        const projection = query.return('n');

        return {
            rid,
            keys,
            text:   compile(projection).text,
            title:  titleProperty,
            fields: Object.keys(properties),
            exact,
        };
    });

    if (!requests.length)
        return [];

    // Keep decimal and long values as text before the driver decodes JSON.
    const { rows } = await sql<Instance>`
        select jsonb_build_object('objectTypeRid', q.rid, 'primaryKey', node #>> '{_id,id}') as object,
               coalesce(nullif(node ->> q.title, ''), node #>> '{_id,id}') as title,
               (select jsonb_object_agg(field, case when field = any(q.exact)
                    then to_jsonb(node ->> field) else node -> field end)
                from unnest(q.fields) field) as properties
        from jsonb_to_recordset(${JSON.stringify(requests)}::jsonb)
            as q(text text, keys text[], rid text, title text, fields text[], exact text[])
        cross join lateral unnest(q.keys) origin(id)
        cross join lateral graph.gql(q.text, jsonb_build_object('sourceId', origin.id), true) result
        cross join lateral (select result.row -> 'n' as node) object_row
    `.execute(graph.trx);

    return rows;
}
