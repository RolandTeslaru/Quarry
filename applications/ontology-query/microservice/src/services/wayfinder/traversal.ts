import { gql, type GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import { getKeys } from '../../items';
import { getMatches, type Graph, type Match } from './postgres';
import type { Connection, Relationship } from './relationships';

import Link      = Ontology.Link;
import Hop       = Ontology.Wayfinder.Hop;
import Reference = Ontology.Object.Reference;



// The objects along a route are n0, n1, …; the intermediary between n0 and n1 is m0.
export function getRouteQuery(route: Relationship[]): GQL.Query {

    const names = ['n0'];
    const paths: GQL.Path[] = [];

    let path = gql.path().node('n0', route[0].hop.source);

    for (const [index, { hop, incoming, outgoing, opposite }] of route.entries()) {
        const target = `n${index + 1}`;

        // A polymorphic intermediary represents this link only when both endpoint keys resolve.
        if (opposite)
            paths.push(gql.path().node(`n${index}`).out(undefined, opposite.label).node(`other${index}`, opposite.type));

        if (incoming && hop.via) {
            names.push(`m${index}`);
            path = path.in(undefined, incoming).node(`m${index}`, hop.via);
        }
        else if (incoming) {
            path = path.in(undefined, incoming).node(target, hop.target);
        }

        if (outgoing)
            path = path.out(undefined, outgoing).node(target, hop.target);

        names.push(target);
    }

    const ids = names.map(name => gql.as(gql.fn.elementId(name), name));

    return gql.match(path, ...paths).return(ids);
}



function hasId(variable: string, keys: Set<Ontology.Object.PK>): GQL.Expression.Predicate {
    return gql.inList(gql.fn.elementId(variable), [...keys]);
}



export function getConnection(row: Match, hop: Hop.Details, index: number): Connection {

    const start = {
        objectTypeRid: hop.source,
        primaryKey:    row[`n${index}`],
    };
    const end = {
        objectTypeRid: hop.target,
        primaryKey:    row[`n${index + 1}`],
    };

    const link: Link = {
        linkTypeRid: hop.linkTypeRid,
        from:        hop.side === 'from' ? start : end,
        to:          hop.side === 'from' ? end : start,
    };

    if (hop.origin) {
        link.viaSide = hop.side;
        link.via     = start;
    } else if (hop.via) {
        link.via = {
            objectTypeRid: hop.via,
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

    const queries: GQL.Query[]   = [];
    const hops:    Hop.Details[] = [];

    for (const relation of relations) {
        const { hop } = relation;
        const keys    = sources[hop.source];

        if (!keys || (targets && !targets[hop.target]))
            continue;

        let query = getRouteQuery([relation]).where(hasId('n0', keys));

        if (targets)
            query = query.where(hasId('n1', targets[hop.target]));

        queries.push(query);
        hops.push(hop);
    }

    const { rows, partial } = await getMatches(graph, queries);

    return {
        connections: rows.map(({ row, query }) => getConnection(row, hops[query], 0)),
        partial,
    };
}
