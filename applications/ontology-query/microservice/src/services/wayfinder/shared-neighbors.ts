import { Ontology } from '@quarry/shared/domain';
import type { Graph } from './postgres';
import type { Relationship } from './relationships';
import { getConnections } from './traversal';

import Wayfinder = Ontology.Wayfinder;



export async function getSharedNeighbors(
    graph:     Graph,
    relations: Relationship[],
    starts:    Ontology.Object.Reference[],
) {

    const { connections, partial } = await getConnections(graph, relations, starts);

    const origins: Record<string, Set<string>> = {};

    for (const { start, end } of connections) {
        const key = Wayfinder.key(end);

        origins[key] ??= new Set<string>();
        origins[key].add(Wayfinder.key(start));
    }

    const links:    Wayfinder.Link[] = [];
    const selected                   = new Set(starts.map(Wayfinder.key));

    for (const { link, end } of connections)
        if (origins[Wayfinder.key(end)].size === selected.size)
            links.push(link);

    return {
        links,
        partial,
    };
}
