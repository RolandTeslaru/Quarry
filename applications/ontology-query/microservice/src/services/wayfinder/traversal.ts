import { gql, type GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import { getKeys } from '../../items';
import { getMatches, type Graph, type Match } from './postgres';
import type { Connection, Relationship } from './relationships';

import Wayfinder = Ontology.Wayfinder;
import Reference = Ontology.Object.Reference;



// The objects along a route are n0, n1, …; the intermediary between n0 and n1 is m0.
export function getRouteQuery(route: Relationship[], keys: Set<Ontology.Object.PK>): GQL.Query {

    const names = ['n0'];
    const paths: GQL.Path[] = [];

    let path = gql.path().node('n0', route[0].direction.source);

    for (const [index, { direction, incoming, outgoing, opposite }] of route.entries()) {
        const target = `n${index + 1}`;

        // A polymorphic intermediary represents this link only when both endpoint keys resolve.
        if (opposite)
            paths.push(gql.path().node(`n${index}`).out(undefined, opposite.label).node(`other${index}`, opposite.type));

        if (incoming && direction.via) {
            names.push(`m${index}`);
            path = path.in(undefined, incoming).node(`m${index}`, direction.via);
        }
        else if (incoming) {
            path = path.in(undefined, incoming).node(target, direction.target);
        }

        if (outgoing)
            path = path.out(undefined, outgoing).node(target, direction.target);

        names.push(target);
    }

    const ids = names.map(name => gql.as(gql.fn.elementId(name), name));

    return gql.match(path, ...paths)
        .where(hasId('n0', keys))
        .return(ids);
}



export function hasId(variable: string, keys: Set<Ontology.Object.PK>): GQL.Expression.Predicate {
    return gql.inList(gql.fn.elementId(variable), [...keys]);
}



export function getConnection(row: Match, direction: Wayfinder.Direction, index: number): Connection {

    const start = {
        objectTypeRid: direction.source,
        primaryKey:    row[`n${index}`],
    };
    const end = {
        objectTypeRid: direction.target,
        primaryKey:    row[`n${index + 1}`],
    };

    const link: Wayfinder.Link = {
        linkTypeRid: direction.linkTypeRid,
        a:           direction.side === 'a' ? start : end,
        b:           direction.side === 'a' ? end : start,
    };

    if (direction.origin) {
        link.fromVia = direction.side;
        link.via     = start;
    } else if (direction.via) {
        link.via = {
            objectTypeRid: direction.via,
            primaryKey:    row[`m${index}`],
        };
    }

    return {
        start,
        end,
        link,
    };
}



export async function getConnections(
    graph:     Graph,
    relations: Relationship[],
    starts:    Iterable<Reference>,
    within?:   Reference[],
) {

    const sources = getKeys(starts);
    const targets = within && getKeys(within);

    const queries:    GQL.Query[]           = [];
    const directions: Wayfinder.Direction[] = [];

    for (const relation of relations) {
        const { direction } = relation;
        const keys = sources[direction.source];

        if (!keys || (targets && !targets[direction.target]))
            continue;

        let query = getRouteQuery([relation], keys);

        if (targets)
            query = query.where(hasId('n1', targets[direction.target]));

        queries.push(query);
        directions.push(direction);
    }

    const { rows, partial } = await getMatches(graph, queries);

    return {
        connections: rows.map(({ row, query }) => getConnection(row, directions[query], 0)),
        partial,
    };
}
