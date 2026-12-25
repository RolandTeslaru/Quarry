import { gql, type GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import type { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { getPrimaryKeys, type ObjectRepository } from '../../object.repository';
import type { Connection, getLinkMap, Relationship } from './relationships';

import Link    = Ontology.Link;
import Hop     = Ontology.Wayfinder.Hop;
import OObject = Ontology.Object;

export interface Graph extends Omit<ReturnType<typeof getLinkMap>, 'links'> {
    tables: OntologyStorageService.Tables;
    match:  (queries: GQL.Query[]) => ReturnType<ObjectRepository['match']>;
}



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

        if (incoming && hop.intermediary) {
            names.push(`m${index}`);
            path = path.in(undefined, incoming).node(`m${index}`, hop.intermediary);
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



export function getConnection(row: ObjectRepository.Match, hop: Hop.Details, index: number): Connection {

    const start = OObject.createRid(hop.source, row[`n${index}`]);
    const end   = OObject.createRid(hop.target, row[`n${index + 1}`]);

    const link: Link = {
        linkTypeRid: hop.linkTypeRid,
        from:        hop.side === 'from' ? start : end,
        to:          hop.side === 'from' ? end : start,
    };

    if (hop.origin) {
        link.intermediary = {
            objectRid: start,
            side:      hop.side,
        };
    } else if (hop.intermediary) {
        link.intermediary = {
            objectRid: OObject.createRid(hop.intermediary, row[`m${index}`]),
        };
    }

    return {
        start,
        end,
        hop,
        link,
    };
}



export async function getConnections(
    graph:     Graph,
    relations: Relationship[],
    starts:    Iterable<OObject.Rid>,
    within?:   OObject.Rid[],
) {

    const sources = getPrimaryKeys(starts);
    const targets = within && getPrimaryKeys(within);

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

    const { rows, partial } = await graph.match(queries);

    return {
        connections: rows.map(({ row, query }) => getConnection(row, hops[query], 0)),
        partial,
    };
}



export function uniqueLinks(links: Link[]) {

    const unique = new Map<Link.Id, Link>();

    for (const link of links)
        unique.set(Link.getId(link), link);

    return [...unique.values()];
}
