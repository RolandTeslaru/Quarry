import { sql, type RawBuilder } from 'kysely';
import type { GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import { getRoute, getRouteQuery } from '../query/graph';
import type { Relationship } from '../services/wayfinder/relationships';
import { matchesType } from './match';

import Filter     = Ontology.Query.Filter;
import ObjectType = Ontology.ObjectType;
import LinkType   = Ontology.LinkType;



export function getEdges(
    filter:    Filter.LinkedTo,
    starts:    Set<ObjectType.Rid>,
    relations: Relationship[],
    schema:    GQL.Schema,
) {

    const { links, targetScope, backingScope } = filter;

    if (links) {
        const hops: Ontology.Wayfinder.Hop[] = [];

        for (const { linkTypeRid, direction } of links)
            for (const side of LinkType.getSides(direction))
                hops.push({
                    linkTypeRid,
                    side,
                });

        relations = getRoute(relations, hops);
    }

    const branches: RawBuilder<unknown>[] = [];

    const targets  = new Set<ObjectType.Rid>();
    const backings = new Set<ObjectType.Rid>();

    for (const relation of relations) {
        const { hop } = relation;

        if (hop.origin || !starts.has(hop.source))
            continue;

        if (!matchesType(targetScope, hop.target))
            continue;

        if (backingScope && (!hop.intermediary || !matchesType(backingScope, hop.intermediary)))
            continue;

        targets.add(hop.target);

        if (hop.intermediary)
            backings.add(hop.intermediary);

        // GQL supplies only the resolved identifiers. Kysely binds the scope's values.
        const { text } = getRouteQuery([relation]).compile('postgres', schema);
        const middle   = hop.intermediary ? sql`m0` : sql`null::text`;

        branches.push(sql`
            select ${hop.source}::text as source, n0, ${hop.target}::text as target, n1,
                   ${hop.intermediary ?? null}::text as backing, ${middle} as m0
            from (${sql.raw(text)}) route
        `);
    }

    if (!branches.length)
        return null;

    return {
        edges: sql.join(branches, sql` union all `),
        targets,
        backings,
    };
}
