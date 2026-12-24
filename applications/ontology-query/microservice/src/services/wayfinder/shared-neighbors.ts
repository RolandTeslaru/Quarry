import { Ontology } from '@quarry/shared/domain';
import type { Graph } from './postgres';
import type { Relationship } from './relationships';
import { getConnections } from './traversal';

import Link      = Ontology.Link;
import Reference = Ontology.Object.Reference;



export async function getSharedNeighbors(
    graph:     Graph,
    relations: Relationship[],
    starts:    Reference[],
) {

    const { connections, partial } = await getConnections(graph, relations, starts);

    const origins: Record<string, Set<string>> = {};

    for (const { start, end } of connections) {
        const key = Reference.getKey(end);

        origins[key] ??= new Set<string>();
        origins[key].add(Reference.getKey(start));
    }

    const links: Link[] = [];
    const selected      = new Set(starts.map(Reference.getKey));

    for (const { link, end } of connections)
        if (origins[Reference.getKey(end)].size === selected.size)
            links.push(link);

    return {
        links,
        partial,
    };
}
