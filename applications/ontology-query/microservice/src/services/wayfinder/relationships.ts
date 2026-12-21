import { createHash } from 'node:crypto';
import { Ontology } from '@quarry/shared/domain';
import type { OntologyStorageService } from '@quarry/ontology-storage-microservice';

import Wayfinder  = Ontology.Wayfinder;
import ObjectType = Ontology.ObjectType;
import LinkType   = Ontology.LinkType;
import Reference  = Ontology.Object.Reference;

export interface Relationship {
    direction: Wayfinder.Direction;
    incoming?: string;
    outgoing?: string;
    opposite?: {
        label: string;
        type:  ObjectType.Rid;
    };
}

export interface Connection {
    start: Reference;
    end:   Reference;
    link:  Wayfinder.Link;
}



export function getGraph(live: Ontology.Generation.Live[], linkTypes: LinkType[], starts: Reference[]) {

    const objectTypes: Record<ObjectType.Rid, ObjectType> = {};

    for (const { objectType } of live)
        objectTypes[objectType.rid] = objectType;

    const mappings = new Map<string, OntologyStorageService.Mapping>();

    const relations:   Relationship[] = [];
    const available:   LinkType[]     = [];
    const unavailable: LinkType[]     = [];

    // Multiple semantic links can use the same physical foreign key.
    function edge(source: ObjectType.Rid, property: Ontology.Property.ApiName, target: ObjectType.Rid) {
        const key   = JSON.stringify([source, property, target]);
        const label = 'e' + createHash('sha256').update(key).digest('hex').slice(0, 32);

        mappings.set(label, {
            source,
            target,
            property,
            pk: objectTypes[target].primaryKey,
            label,
        });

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

            const direction: Wayfinder.Direction = {
                linkTypeRid: link.rid,
                side,
                name: sides[side].displayName,
                source,
                target,
            };

            if (backing.kind === 'foreign-key') {
                const { property } = backing.foreignKey;

                if (backing.foreignKey.side === side)
                    relations.push({
                        direction,
                        outgoing: edge(source, property, target),
                    });
                else
                    relations.push({
                        direction,
                        incoming: edge(target, property, source),
                    });

                continue;
            }

            const via      = backing.objectTypeRid;
            const incoming = edge(via, backing.foreignKeys[side], source);
            const outgoing = edge(via, backing.foreignKeys[other], target);

            relations.push({
                direction: {
                    ...direction,
                    via,
                },
                incoming,
                outgoing,
            });

            relations.push({
                direction: {
                    ...direction,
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
    const edges     = [...mappings.values()];

    const nodes = live.filter(node => reachable.has(node.objectType.rid));
    const types: Wayfinder.Graph['types'] = {};

    for (const { objectType } of nodes) {
        const { rid, name, ui } = objectType;

        types[rid] = {
            rid,
            name,
            ui,
        };
    }

    return {
        nodes,
        edges: edges.filter(mapping => reachable.has(mapping.source)),
        types,
        relations: relations.filter(({ direction }) => reachable.has(direction.source)),
        unavailable: unavailable
            .filter(({ sides, backing }) =>
                reachable.has(sides.a.objectTypeRid) ||
                reachable.has(sides.b.objectTypeRid) ||
                (backing.kind === 'object' && reachable.has(backing.objectTypeRid)),
            )
            .map(link => link.name),
    };
}



export function getReachableTypes(starts: Reference[], links: LinkType[]) {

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
