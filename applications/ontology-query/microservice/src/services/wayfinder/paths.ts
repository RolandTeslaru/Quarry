import { BadRequestException } from '@nestjs/common';
import { gql, type GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import { getKeys } from '../../items';
import { getMatches, type Graph } from './postgres';
import type { Connection, Relationship } from './relationships';
import { getConnection, getConnections, getRouteQuery, hasId } from './traversal';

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

    let type  = source;
    let query = getRouteQuery(route, keys);

    for (const [index, { direction }] of route.entries()) {
        const { intersection, filters } = hops[index];

        if (type !== direction.source)
            return empty;

        type = direction.target;

        const target = `n${index + 1}`;
        const via    = direction.origin ? `n${index}` : `m${index}`;

        if (intersection.length) {
            const allowed = getKeys(intersection)[type];

            if (!allowed)
                return empty;

            query = query.where(hasId(target, allowed));
        }

        for (const filter of filters) {
            const rid      = filter.on === 'link' ? direction.via : type;
            const variable = filter.on === 'link' ? via : target;

            const properties = rid && graph.tables[rid].objectType.properties;

            if (!properties || rid !== filter.objectTypeRid || !Object.hasOwn(properties, filter.property))
                throw new BadRequestException('Unknown property for this relationship');

            query = query.where(getCondition(variable, filter));
        }
    }

    const { rows, partial } = await getMatches(graph, [query]);

    for (const { row } of rows)
        for (const [index, { direction }] of route.entries())
            links.push(getConnection(row, direction, index).link);

    return {
        links,
        partial,
    };
}



function getCondition(variable: string, filter: Wayfinder.Condition): GQL.Expression.Predicate {

    const { property, operator, value } = filter;
    const field = gql.ref(variable, property);

    switch (operator) {
        case 'present':  return gql.isNotNull(field);
        case 'missing':  return gql.isNull(field);
        case 'contains': return gql.contains(gql.fn.lower(field), gql.fn.lower(gql.value(value)));
        case 'equals':   return gql.compare(field, '=', value);
        case 'excludes': return gql.compare(field, '<>', value);
        case 'atLeast':  return gql.compare(field, '>=', value);
        case 'below':    return gql.compare(field, '<', value);
    }
}



// Breadth-first, one logical hop at a time, so an object-backed link counts once.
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
