import type { GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';

import Hop        = Ontology.Wayfinder.Hop;
import ObjectType = Ontology.ObjectType;
import LinkType   = Ontology.LinkType;
import Tables     = OntologyStorageService.Tables;

/** A hop, and the foreign keys that take it there. They're named by their label in `links`. */
export interface Join {
    hop:       Hop.Details;
    incoming?: string;          // held by where it leads, or by the object that stores the link
    outgoing?: string;          // held by where it starts, or by the object that stores the link

    // Leaving from the object that stores the link: its other end, which must exist too.
    opposite?: {
        label: string;
        type:  ObjectType.Rid;
    };
}

/** What a search reads from: the objects' tables, and how they join. */
export interface Sources {
    tables: Tables;
    joins:  Join[];
    links:  GQL.Schema['links'];
}



// Two joins for each link type, one from each end, and two more if an object of its own stores the link.
export function getJoins(tables: Tables, linkTypes: LinkType[]) {

    const objectTypes: Record<ObjectType.Rid, ObjectType> = {};

    for (const { objectType } of Object.values(tables))
        objectTypes[objectType.rid] = objectType;

    const joins:       Join[]   = [];
    const unavailable: string[] = [];

    const links: GQL.Schema['links'] = {};

    // Each side of an object-backed link is a foreign key of its own.
    function addKey(link: LinkType, side: LinkType.SideKey, property: Ontology.Property.ApiName) {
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
            unavailable.push(link.name);
            continue;
        }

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
                const label = addKey(link, holder, property);

                if (holder === side)
                    joins.push({
                        hop,
                        outgoing: label,
                    });
                else
                    joins.push({
                        hop,
                        incoming: label,
                    });

                continue;
            }

            const intermediary = backing.objectTypeRid;

            const incoming = addKey(link, side, backing.foreignKeys[side]);
            const outgoing = addKey(link, other, backing.foreignKeys[other]);

            joins.push({
                hop: {
                    ...hop,
                    intermediary,
                },
                incoming,
                outgoing,
            });

            joins.push({
                hop: {
                    ...hop,
                    intermediary,
                    source: intermediary,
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

    return {
        joins,
        links,
        unavailable,
    };
}
