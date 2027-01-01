import { gql, type GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import { getPrimaryKeys } from '../../object.repository';
import { getRouteQuery } from '../../query/graph';
import type { Join } from '../../query/joins';
import type { WayfinderRepository } from './wayfinder.repository';

import Link    = Ontology.Link;
import Hop     = Ontology.Wayfinder.Hop;
import OObject = Ontology.Object;

export interface Connection {
    start: OObject.Rid;
    end:   OObject.Rid;
    hop:   Hop.Details;
    link:  Link;
}

export interface ConnectionQuery {
    hop:   Hop.Details;
    query: GQL.Query;
}



// One query for each join that leaves from these objects, or that leads from them into `within`.
export function getConnectionQueries(joins: Join[], starts: Iterable<OObject.Rid>, within?: OObject.Rid[]) {

    const sources = getPrimaryKeys(starts);
    const targets = within && getPrimaryKeys(within);

    const queries: ConnectionQuery[] = [];

    for (const join of joins) {
        const { hop } = join;
        const keys    = sources[hop.source];

        if (!keys || (targets && !targets[hop.target]))
            continue;

        let query = getRouteQuery([join]).where(hasId('n0', keys));

        if (targets)
            query = query.where(hasId('n1', targets[hop.target]));

        queries.push({
            query,
            hop,
        });
    }

    return queries;
}



function hasId(variable: string, keys: Set<OObject.PK>): GQL.Expression.Predicate {
    return gql.inList(gql.fn.elementId(variable), [...keys]);
}



// What a row found: the hop at `index` along its route, between two real objects.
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



export function uniqueLinks(links: Link[]) {

    const unique = new Map<Link.Id, Link>();

    for (const link of links)
        unique.set(Link.getId(link), link);

    return [...unique.values()];
}
