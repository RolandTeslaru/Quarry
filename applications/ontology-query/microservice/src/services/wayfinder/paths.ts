import { BadRequestException } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import { gql, type GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import { getKeys } from '../../items';
import { containsText } from '../../search/match';
import { getMatches, identifiers, type Graph, type Segment } from './pggraph';
import type { Connection, Relationship } from './relationships';
import { getConnection, getConnections, getSegments } from './traversal';

import Wayfinder = Ontology.Wayfinder;
import Reference = Ontology.Object.Reference;



export async function getPaths(
    graph:     Graph,
    relations: Relationship[],
    starts:    Reference[],
    hops:      Wayfinder.Hop[],
) {

    const byDirection = new Map(relations.map(relation => [
        Wayfinder.relationKey(relation.direction),
        relation,
    ]));

    const route = hops.map(hop => {
        const relation = byDirection.get(Wayfinder.relationKey(hop));

        if (!relation)
            throw new BadRequestException('This relationship is unavailable');

        return relation;
    });

    const source = route[0].direction.source;
    const keys   = getKeys(starts)[source];

    const links: Wayfinder.Link[] = [];
    const empty = {
        links,
        partial: false,
    };

    if (!keys)
        return empty;

    let type = source;

    const segments:   Segment[]                                 = [];
    const conditions: Record<string, GQL.Expression.Predicate[]> = {};
    const predicates: RawBuilder<unknown>[]                     = [];

    for (const [index, relation] of route.entries()) {
        const { direction } = relation;
        const { intersection, filters } = hops[index];

        if (type !== direction.source)
            return empty;

        type = direction.target;
        segments.push(...getSegments(graph, relation, index));

        const target = `n${index + 1}`;
        const via    = direction.origin ? `n${index}` : `m${index}`;

        if (intersection.length) {
            const allowed = getKeys(intersection)[type];

            if (!allowed)
                return empty;

            conditions[target] = [identifiers(target, allowed)];
        }

        for (const filter of filters) {
            const rid      = filter.on === 'link' ? direction.via : type;
            const variable = filter.on === 'link' ? via : target;

            const properties = rid && graph.tables[rid].objectType.properties;

            if (!properties || rid !== filter.objectTypeRid || !Object.hasOwn(properties, filter.property))
                throw new BadRequestException('Unknown property for this relationship');

            const condition = getCondition(variable, properties[filter.property].type, filter);

            if ('kind' in condition) {
                conditions[variable] ??= [];
                conditions[variable].push(condition);
            } else {
                predicates.push(condition);
            }
        }
    }

    const { rows, partial } = await getMatches(graph, [{
        keys,
        segments,
        filters: conditions,
    }], predicates);

    for (const { row } of rows)
        for (const [index, { direction }] of route.entries())
            links.push(getConnection(row, direction, index).link);

    return {
        links,
        partial,
    };
}



function getCondition(
    variable: string,
    type:     Ontology.Property.Type,
    filter:   Wayfinder.Condition,
): GQL.Expression.Predicate | RawBuilder<unknown> {

    const { property, operator, value } = filter;
    const field = gql.ref(variable, property);

    if (operator === 'present')
        return gql.isNotNull(field);

    if (operator === 'missing')
        return gql.isNull(field);

    // pgGraph lacks case-insensitive substring matching and exact PostgreSQL numeric and temporal comparisons.
    const text = sql`result.row -> ${variable}::text ->> ${property}::text`;

    if (operator === 'contains')
        return containsText(text, value);

    const comparison = {
        equals:   '=',
        excludes: '<>',
        atLeast:  '>=',
        below:    '<',
    } as const;

    const op = comparison[operator];

    if (type === 'string')
        return gql.compare(field, op, value);

    const cast = {
        integer:   'integer',
        long:      'bigint',
        decimal:   'numeric',
        double:    'double precision',
        boolean:   'boolean',
        date:      'date',
        timestamp: 'timestamptz',
    } as const;

    const target = sql.raw(cast[type]);

    return sql`(${text})::${target} ${sql.raw(op)} ${value}::${target}`;
}



// pgGraph 1.2 has no GQL shortest selector. Expand one logical hop at a time, including object-backed links.
export async function getShortestPaths(graph: Graph, relations: Relationship[], starts: Reference[]) {

    const [source, target] = starts;

    const goal    = Wayfinder.key(target);
    const visited = new Set([Wayfinder.key(source)]);
    const parents = new Map<string, Connection>();

    let frontier = [source];
    let partial  = false;

    const links: Wayfinder.Link[] = [];

    for (let depth = 0; depth < Wayfinder.MAX_DEPTH && frontier.length; depth++) {
        const result = await getConnections(graph, relations, frontier);

        partial ||= result.partial;
        frontier = [];

        for (const connection of result.connections) {
            const key = Wayfinder.key(connection.end);

            if (visited.has(key))
                continue;

            visited.add(key);
            parents.set(key, connection);
            frontier.push(connection.end);
        }

        if (parents.has(goal)) {
            let current = parents.get(goal);

            while (current) {
                links.unshift(current.link);
                current = parents.get(Wayfinder.key(current.start));
            }

            return {
                links,
                partial,
            };
        }
    }

    return {
        links,
        partial: partial || frontier.length > 0,
    };
}
