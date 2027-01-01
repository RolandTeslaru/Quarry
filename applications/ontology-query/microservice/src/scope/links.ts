import { sql, type RawBuilder } from 'kysely';
import type { GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import { getRoute, getRouteQuery } from '../query/graph';
import type { Relationship } from '../services/wayfinder/relationships';
import { matchesType } from './match';

import Filter     = Ontology.Query.Filter;
import ObjectType = Ontology.ObjectType;
import LinkType   = Ontology.LinkType;
import Scope      = Ontology.Query.Scope;

interface FollowedRelation {
    relation:      Relationship;
    backingScope?: Scope;
}



/**
 * The links a filter follows, as rows from the objects it filters to the ones they lead to. None if no link fits.
 * `selectBacking` gives the objects of a type that a scope matches.
 */
export function getEdges(
    filter:        Filter.LinkedTo,
    starts:        Set<ObjectType.Rid>,
    relations:     Relationship[],
    schema:        GQL.Schema,
    selectBacking: (scope: Scope, rid: ObjectType.Rid) => RawBuilder<unknown>,
) {

    const { links, targetScope } = filter;

    const branches: RawBuilder<unknown>[] = [];

    const targets = new Set<ObjectType.Rid>();

    for (const { relation, backingScope } of getFollowedRelations(relations, links)) {
        const { hop } = relation;
        const { source, target, intermediary } = hop;

        if (hop.origin || !starts.has(source))
            continue;

        if (!matchesType(targetScope, target))
            continue;

        let condition = sql``;

        if (backingScope) {
            if (!intermediary || !matchesType(backingScope, intermediary))
                continue;

            condition = sql`where m0 in (
                select backing.primary_key from (${selectBacking(backingScope, intermediary)}) backing
            )`;
        }

        targets.add(target);

        // GQL supplies only the resolved identifiers. Kysely binds the scope's values.
        const { text } = getRouteQuery([relation]).compile('postgres', schema);

        branches.push(sql`
            select ${source}::text as source, n0, ${target}::text as target, n1
            from (${sql.raw(text)}) route ${condition}
        `);
    }

    if (!branches.length)
        return null;

    return {
        edges: sql.join(branches, sql` union all `),
        targets,
    };
}



// Without links, every relation is followed. A link that goes both ways has two.
function getFollowedRelations(relations: Relationship[], links: Filter.LinkedTo['links']): FollowedRelation[] {

    if (!links)
        return relations.map(relation => ({ relation }));

    const followed: FollowedRelation[] = [];

    for (const { linkTypeRid, direction, backingScope } of links) {
        const hops = LinkType.getSides(direction).map(side => ({
            linkTypeRid,
            side,
        }));

        for (const relation of getRoute(relations, hops))
            followed.push({
                relation,
                backingScope,
            });
    }

    return followed;
}
