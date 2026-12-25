import { BadRequestException } from '@nestjs/common';
import { gql, type GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import type { Connection } from './relationships';
import { getConnection, getConnections, getRouteQuery, uniqueLinks, type Graph } from './traversal';

import Quicksearch = Ontology.Quicksearch;
import Link        = Ontology.Link;
import Wayfinder   = Ontology.Wayfinder;
import Hop         = Ontology.Wayfinder.Hop;
import OObject     = Ontology.Object;



export async function getPaths(graph: Graph, path: Wayfinder.Path) {

    const { start, hops } = path;

    const byHop = new Map(graph.relations.map(relation => [
        Hop.getKey(relation.hop),
        relation,
    ]));

    const route = hops.map(hop => {
        const relation = byHop.get(Hop.getKey(hop));

        if (!relation)
            throw new BadRequestException('This relationship is unavailable');

        return relation;
    });

    const links: Link[] = [];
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

    for (const [index, { hop }] of route.entries()) {
        const { filters } = hops[index];

        if (type !== hop.source)
            return empty;

        type = hop.target;

        const target       = `n${index + 1}`;
        const intermediary = hop.origin ? `n${index}` : `m${index}`;

        for (const filter of filters) {
            const rid      = filter.on === 'link' ? hop.intermediary : type;
            const variable = filter.on === 'link' ? intermediary : target;

            assertProperty(graph, rid, filter);
            query = query.where(getCondition(variable, filter));
        }
    }

    const { rows, partial } = await graph.match([query]);

    for (const { row } of rows)
        for (const [index, { hop }] of route.entries())
            links.push(getConnection(row, hop, index).link);

    return {
        links: uniqueLinks(links),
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
export async function getShortestPaths(graph: Graph, starts: OObject.Rid[]) {

    const [source, target] = starts;

    const visited = new Set([source]);
    const parents = new Map<OObject.Rid, Connection>();

    let frontier = [source];
    let partial  = false;

    const links: Link[] = [];

    for (let depth = 0; depth < Wayfinder.MAX_DEPTH && frontier.length; depth++) {
        const result = await getConnections(graph, graph.relations, frontier);

        partial ||= result.partial;
        frontier = [];

        for (const connection of result.connections) {
            const { end } = connection;

            if (visited.has(end))
                continue;

            visited.add(end);
            parents.set(end, connection);
            frontier.push(end);
        }

        if (parents.has(target)) {
            let current = parents.get(target);

            while (current) {
                links.unshift(current.link);
                current = parents.get(current.start);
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
