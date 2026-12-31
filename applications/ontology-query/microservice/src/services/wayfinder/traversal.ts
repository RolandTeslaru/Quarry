import { gql, type GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import type { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { getPrimaryKeys } from '../../object.repository';
import { getRouteQuery } from '../../query/graph';
import type { WayfinderRepository } from './wayfinder.repository';
import type { Connection, getLinkMap, Relationship } from './relationships';

import Link    = Ontology.Link;
import Hop     = Ontology.Wayfinder.Hop;
import OObject = Ontology.Object;

export interface ConnectionQuery {
    hop:   Hop.Details;
    query: GQL.Query;
}

export interface Graph extends ReturnType<typeof getLinkMap> {
    tables: OntologyStorageService.Tables;
    match:  (queries: GQL.Query[]) => ReturnType<WayfinderRepository['match']>;
}



function hasId(variable: string, keys: Set<Ontology.Object.PK>): GQL.Expression.Predicate {
    return gql.inList(gql.fn.elementId(variable), [...keys]);
}



export function getConnection(row: WayfinderRepository.Match, hop: Hop.Details, index: number): Connection {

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



export function getConnectionQueries(
    relations: Relationship[],
    starts:    Iterable<OObject.Rid>,
    within?:   OObject.Rid[],
) {

    const sources = getPrimaryKeys(starts);
    const targets = within && getPrimaryKeys(within);

    const queries: ConnectionQuery[] = [];

    for (const relation of relations) {
        const { hop } = relation;
        const keys    = sources[hop.source];

        if (!keys || (targets && !targets[hop.target]))
            continue;

        let query = getRouteQuery([relation]).where(hasId('n0', keys));

        if (targets)
            query = query.where(hasId('n1', targets[hop.target]));

        queries.push({
            query,
            hop,
        });
    }

    return queries;
}



export async function getConnections(graph: Graph, starts: Iterable<OObject.Rid>, within?: OObject.Rid[]) {

    const queries = getConnectionQueries(graph.relations, starts, within);
    const { rows, partial } = await graph.match(queries.map(entry => entry.query));

    return {
        connections: rows.map(({ row, query }) => getConnection(row, queries[query].hop, 0)),
        partial,
    };
}



export function uniqueLinks(links: Link[]) {

    const unique = new Map<Link.Id, Link>();

    for (const link of links)
        unique.set(Link.getId(link), link);

    return [...unique.values()];
}
