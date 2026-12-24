import type { GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';

import Wayfinder  = Ontology.Wayfinder;
import Hop        = Ontology.Wayfinder.Hop;
import ObjectType = Ontology.ObjectType;
import LinkType   = Ontology.LinkType;
import Link       = Ontology.Link;
import Reference  = Ontology.Object.Reference;

export interface Relationship {
    hop:       Hop.Details;
    incoming?: string;
    outgoing?: string;
    opposite?: {
        label: string;
        type:  ObjectType.Rid;
    };
}

type Origin = Pick<Reference, 'objectTypeRid'>;

export interface Connection {
    start: Reference;
    end:   Reference;
    link:  Link;
}



export function getGraph(live: Ontology.Generation.Live[], linkTypes: LinkType[], starts: Origin[]) {

    const objectTypes: Record<ObjectType.Rid, ObjectType> = {};

    for (const { objectType } of live)
        objectTypes[objectType.rid] = objectType;

    const links: GQL.Schema['links'] = {};

    const relations:   Relationship[] = [];
    const available:   LinkType[]     = [];
    const unavailable: LinkType[]     = [];

    // Each side of an object-backed link is a foreign key of its own.
    function edge(link: LinkType, side: LinkType.SideKey, property: Ontology.Property.ApiName) {
        const label = `${link.rid}:${side}`;

        links[label] = { column: property };

        return label;
    }

    for (const link of linkTypes) {
        const { sides, backing } = link;

        const health = Ontology.Validation.LinkType.getMappingHealth(link, {
            objectTypes,
            joinDatasetSchema: null,
        });

        if (backing.kind === 'dataset' || Object.values(health).some(status => status !== 'ok')) {
            unavailable.push(link);
            continue;
        }

        available.push(link);

        for (const side of LinkType.SideKey.options) {
            const other  = LinkType.getOtherSide(side);
            const source = sides[side].objectTypeRid;
            const target = sides[other].objectTypeRid;

            const hop: Hop.Details = {
                linkTypeRid: link.rid,
                side,
                name: sides[side].displayName,
                source,
                target,
            };

            if (backing.kind === 'foreign-key') {
                const { side: holder, property } = backing.foreignKey;
                const label = edge(link, holder, property);

                if (holder === side)
                    relations.push({
                        hop,
                        outgoing: label,
                    });
                else
                    relations.push({
                        hop,
                        incoming: label,
                    });

                continue;
            }

            const via      = backing.objectTypeRid;
            const incoming = edge(link, side, backing.foreignKeys[side]);
            const outgoing = edge(link, other, backing.foreignKeys[other]);

            relations.push({
                hop: {
                    ...hop,
                    via,
                },
                incoming,
                outgoing,
            });

            relations.push({
                hop: {
                    ...hop,
                    via,
                    source: via,
                    origin: 'intermediary',
                    name:   objectTypes[target].name,
                },
                outgoing,
                opposite: {
                    label: incoming,
                    type:  source,
                },
            });
        }
    }

    const reachable = getReachableTypes(starts, available);
    const types: Wayfinder.Graph['types'] = {};

    for (const { rid, name, ui } of Object.values(objectTypes)) {
        if (!reachable.has(rid))
            continue;

        types[rid] = {
            rid,
            name,
            ui,
        };
    }

    return {
        links,
        types,
        relations: relations.filter(({ hop }) => reachable.has(hop.source)),
        unavailable: unavailable
            .filter(({ sides, backing }) =>
                reachable.has(sides.from.objectTypeRid) ||
                reachable.has(sides.to.objectTypeRid) ||
                (backing.kind === 'object' && reachable.has(backing.objectTypeRid)),
            )
            .map(link => link.name),
    };
}



export function getReachableTypes(starts: Origin[], links: LinkType[]) {

    const groups = links
        .filter(link => link.backing.kind !== 'dataset')
        .map(link => {
            const members = LinkType.getObjectTypeRids(link);

            return new Set(members);
        });

    const reachable = new Set(starts.map(start => start.objectTypeRid));

    for (const rid of reachable) {
        for (const group of groups) {
            if (!group.has(rid))
                continue;

            for (const member of group)
                reachable.add(member);
        }
    }

    return reachable;
}
