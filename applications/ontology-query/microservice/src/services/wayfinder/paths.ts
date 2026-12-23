import { BadRequestException } from '@nestjs/common';
import { gql, type GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import { getMatches, type Graph } from './postgres';
import type { Connection, Relationship } from './relationships';
import { getConnection, getConnections, getRouteQuery } from './traversal';

import Quicksearch = Ontology.Quicksearch;
import Wayfinder   = Ontology.Wayfinder;
import Reference   = Ontology.Object.Reference;



export async function getPaths(
    graph:     Graph,
    relations: Relationship[],
    path:      Wayfinder.Path,
) {

    const { start, hops } = path;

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

    const links: Wayfinder.Link[] = [];
    const empty = {
        links,
        partial: false,
    };

    let type  = start.objectTypeRid;
    let query = getRouteQuery(route);

    for (const filter of start.filters) {
        assertProperty(graph, type, filter);
        query = query.where(getCondition('n0', filter));
    }

    for (const [index, { direction }] of route.entries()) {
        const { filters } = hops[index];

        if (type !== direction.source)
            return empty;

        type = direction.target;

        const target = `n${index + 1}`;
        const via    = direction.origin ? `n${index}` : `m${index}`;

        for (const filter of filters) {
            const rid      = filter.on === 'link' ? direction.via : type;
            const variable = filter.on === 'link' ? via : target;

            assertProperty(graph, rid, filter);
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



function assertProperty(graph: Graph, rid: Ontology.ObjectType.Rid | undefined, filter: Quicksearch.PropertyFilter) {

    const properties = rid && graph.tables[rid]?.objectType.properties;

    if (!properties || rid !== filter.objectTypeRid || !Object.hasOwn(properties, filter.property))
        throw new BadRequestException('Unknown property for this relationship');
}



function getCondition(variable: string, filter: Quicksearch.PropertyFilter): GQL.Expression.Predicate {

    const field = gql.ref(variable, filter.property);

    switch (filter.operator) {
        case 'present':
            return gql.isNotNull(field);
        case 'missing':
            return gql.isNull(field);
        case 'in':
            return gql.inList(field, filter.values);
        case 'contains':
            return gql.contains(gql.fn.lower(field), gql.fn.lower(gql.value(filter.value)));
        case 'range': {
            const bounds: GQL.Expression.Predicate[] = [];

            if (filter.from !== undefined)
                bounds.push(gql.compare(field, '>=', filter.from));

            if (filter.to !== undefined)
                bounds.push(gql.compare(field, '<', filter.to));

            return gql.and(...bounds);
        }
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
