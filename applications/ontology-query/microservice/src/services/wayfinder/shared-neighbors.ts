import { Ontology } from '@quarry/shared/domain';
import { getConnections, uniqueLinks, type Graph } from './traversal';

import Link    = Ontology.Link;
import OObject = Ontology.Object;



export async function getSharedNeighbors(graph: Graph, starts: OObject.Rid[]) {

    const { connections, partial } = await getConnections(graph, graph.relations, starts);

    const origins: Record<OObject.Rid, Set<OObject.Rid>> = {};

    for (const { start, end } of connections) {
        origins[end] ??= new Set();
        origins[end].add(start);
    }

    const links: Link[] = [];
    const selected      = new Set(starts);

    for (const { link, end } of connections)
        if (origins[end].size === selected.size)
            links.push(link);

    return {
        links: uniqueLinks(links),
        partial,
    };
}
