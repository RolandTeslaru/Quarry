import { Ontology } from '@quarry/shared/domain';
import type { Graph } from './pggraph';
import type { Relationship } from './relationships';
import { getConnections } from './traversal';

import Wayfinder = Ontology.Wayfinder;



export async function getSharedNeighbors(
    graph:     Graph,
    relations: Relationship[],
    starts:    Ontology.Object.Reference[],
) {

    const { connections, partial } = await getConnections(graph, relations, starts);
    const origins = new Map<string, Set<string>>();

    for (const { start, end } of connections) {
        const key     = Wayfinder.key(end);
        const sources = origins.get(key) ?? new Set<string>();

        sources.add(Wayfinder.key(start));
        origins.set(key, sources);
    }

    const links:    Wayfinder.Link[] = [];
    const selected                   = new Set(starts.map(Wayfinder.key));

    for (const { link, end } of connections)
        if (origins.get(Wayfinder.key(end))?.size === selected.size)
            links.push(link);

    return {
        links,
        partial,
    };
}
