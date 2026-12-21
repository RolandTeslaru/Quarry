import dagre from '@dagrejs/dagre'
import { Constellation, Graph, Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { ConstellationSDK, ConstellationSDKImpl } from '../sdk'
import { getEdges, getNodesByObject } from '../selectors'

import Wayfinder = Ontology.Wayfinder

export class GraphActions extends ActionGroup<ConstellationSDKImpl> {

    protected readonly log = log.withContext('Constellation.Actions.Graph')



    public add(rid: Constellation.Rid, object: Ontology.Object.Reference): void {
        this.addMany(rid, [object])
    }



    public addMany(rid: Constellation.Rid, objects: Iterable<Ontology.Object.Reference>): void {

        this.sdk.actions.edit(rid, document => {
            document.selection = insertNodes(document, objects)
        })
    }



    public connect(rid: Constellation.Rid, links: Iterable<Wayfinder.Link>): number {

        const all = new Map<string, Wayfinder.Link>()

        for (const link of this.sdk.selectors.getLinks(this.sdk.state.documents[rid].edges))
            all.set(Wayfinder.linkKey(link), link)

        const additions: Wayfinder.Link[] = []

        for (const link of links) {
            if (all.has(Wayfinder.linkKey(link)))
                continue

            all.set(Wayfinder.linkKey(link), link)
            additions.push(link)
        }

        if (!additions.length)
            return 0

        this.sdk.actions.edit(rid, document => {
            document.expansion = insertLinkedObjects(document, additions)
            document.edges     = getEdges(document.nodes, all.values())
            document.isDirty   = true
        })

        return additions.length
    }



    public select(rid: Constellation.Rid, nodeRids: Iterable<Graph.Node.Rid>): void {
        this.sdk.setState(state => {
            state.documents[rid].selection = [...nodeRids]
        })
    }



    public remove(rid: Constellation.Rid, nodeRids: Iterable<Graph.Node.Rid>): void {

        this.sdk.actions.edit(rid, document => {
            for (const nodeRid of nodeRids)
                document.reducers.node.remove(document, nodeRid)

            document.selection = document.selection.filter(id => id in document.nodes)
        })
    }



    public setSearches(rid: Constellation.Rid, searches: Wayfinder.Search[]): void {
        this.sdk.actions.edit(rid, document => {
            document.searches = searches
            document.isDirty  = true
        })
    }



    public setPositions(
        rid:       Constellation.Rid,
        positions: Record<Graph.Node.Rid, Graph.Node['position']>,
    ): void {

        this.sdk.actions.edit(rid, document => {
            document.reducers.layout.node.setPositions(document, positions)
        })
    }



    public arrange(rid: Constellation.Rid): void {

        const { nodes, edges } = this.sdk.state.documents[rid]
        const graph = new dagre.graphlib.Graph()

        graph.setGraph({
            rankdir: 'LR',
            ranksep: Graph.Document.COLUMN_GAP,
            nodesep: Graph.Document.ROW_GAP,
        })
        graph.setDefaultEdgeLabel(() => ({}))

        for (const node of Object.values(nodes))
            graph.setNode(node.rid, {
                width:  156,
                height: 92,
            })

        for (const edge of Object.values(edges))
            graph.setEdge(edge.sourceRid, edge.targetRid)

        dagre.layout(graph)

        const positions: Record<Graph.Node.Rid, Graph.Node['position']> = {}

        for (const node of Object.values(nodes)) {
            const { x, y } = graph.node(node.rid)

            positions[node.rid] = {
                x,
                y,
            }
        }

        this.setPositions(rid, positions)
    }
}



// Lay out a path one hop at a time, keeping existing positions intact.
function insertLinkedObjects(document: ConstellationSDK.Document, links: Wayfinder.Link[]) {

    const placed = getNodesByObject(document.nodes)
    const expansion: ConstellationSDK.Expansion = {}

    let pending = links
    let hop     = 0

    while (pending.length) {
        const next:    Wayfinder.Link[]                 = []
        const parents: Record<string, Graph.Node.Rid> = {}

        const layer: Ontology.Object.Reference[] = []
        const anchors = new Set<Graph.Node.Rid>()

        for (const link of pending) {
            const a = Wayfinder.key(link.a)
            const b = Wayfinder.key(link.b)

            if (!placed[a] && !placed[b])
                next.push(link)
            else if (!placed[a]) {
                layer.push(link.a)
                parents[a] ??= placed[b].rid
                anchors.add(placed[b].rid)
            }
            else if (!placed[b]) {
                layer.push(link.b)
                parents[b] ??= placed[a].rid
                anchors.add(placed[a].rid)
            }
        }

        if (!layer.length)
            break

        const inserted = insertNodes(document, layer, [...anchors])

        for (const id of inserted) {
            const node = document.nodes[id]
            const key  = Wayfinder.key(node.object)

            placed[key] = node
            expansion[id] = {
                from: { ...document.nodes[parents[key]].position },
                hop,
            }
        }

        pending = next
        hop++
    }

    return expansion
}



function insertNodes(
    document: ConstellationSDK.Document,
    objects:  Iterable<Ontology.Object.Reference>,
    anchors:  Graph.Node.Rid[] = [],
) {

    const existing  = getNodesByObject(document.nodes)
    const selected  = new Set<Graph.Node.Rid>()
    const additions = new Map<string, Ontology.Object.Reference>()

    for (const object of objects) {
        const key  = Wayfinder.key(object)
        const node = existing[key]

        if (node)
            selected.add(node.rid)
        else
            additions.set(key, object)
    }

    if (!additions.size)
        return [...selected]

    const placed = Object.values(document.nodes)
    const origin = document.nodes[anchors[0]]?.position ?? {
        x: 0,
        y: 0,
    }

    const count = additions.size
    const left  = placed.reduce((x, node) => Math.max(x, node.position.x + 260), origin.x)

    // Leave the incoming side free when expanding a node in an existing graph.
    const radial = count > 4 && anchors.length === 1
    const span   = placed.length <= 1 ? 2 * Math.PI : 1.5 * Math.PI
    const radius = Math.max(236, count * 132 / span)

    let index = 0

    for (const object of additions.values()) {
        const rid = Constellation.Node.createRid()

        let x = left
        let y = origin.y + (index - (count - 1) / 2) * 128

        if (anchors.length === 2 && count === 1) {
            const other = document.nodes[anchors[1]].position

            x = (origin.x + other.x) / 2
            y = Math.min(origin.y, other.y) - 190
        }

        if (radial) {
            const angle = span * ((index + 0.5) / count - 0.5)
            x = origin.x + radius * 1.35 * Math.cos(angle)
            y = origin.y + radius * Math.sin(angle)
        }

        document.reducers.node.add(document, {
            rid,
            object,
            position: {
                x,
                y,
            },
        })

        selected.add(rid)
        index++
    }

    return [...selected]
}
