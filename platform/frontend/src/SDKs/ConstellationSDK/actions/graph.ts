import { Constellation, Foundations, Graph, Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { arrange, getRankBlock, type Layout } from '@/components/Graph/layouts'
import type { ConstellationSDK, ConstellationSDKImpl } from '../sdk'
import { getCanvasEdges, getCanvasNodes, getCanvasRid, getEdges, getNodesByObject } from '../selectors'

import Wayfinder = Ontology.Wayfinder

type Positions = Record<Graph.Node.Rid, Graph.Node['position']>

const NODE_SIZE: Graph.Document.Size = {
    width:  156,
    height: 92,
}

const NODE_STEP: Graph.Node['position'] = {
    x: NODE_SIZE.width + Graph.Document.ROW_GAP,
    y: NODE_SIZE.height + Graph.Document.ROW_GAP,
}

// New objects of one type past this count arrive as a group.
const MAX_UNGROUPED_OBJECTS = 100

// Past this count, a ring around one node is too wide to read.
const MAX_RING_NODES = 24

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



    public setEdgeType(rid: Constellation.Rid, edgeType: Constellation['edgeType']): void {
        this.sdk.actions.edit(rid, document => {
            document.edgeType = edgeType
            document.isDirty  = true
        })
    }



    public group(rid: Constellation.Rid, nodeRids: Iterable<Graph.Node.Rid>): void {

        this.sdk.actions.edit(rid, document => {
            const members  = Array.from(nodeRids, nodeRid => document.nodes[nodeRid])
            const groupRid = Constellation.Group.createRid()
            const position = { ...members[0].position }

            for (const member of members) {
                member.groupRid = groupRid
                document.reducers.layout.node.setPosition(document, member.rid, position)
            }

            document.isDirty = true
        })
    }



    // Any of a group's objects can leave it; the rest stay grouped.
    public ungroup(rid: Constellation.Rid, nodeRids: Iterable<Graph.Node.Rid>): void {

        const leaving = new Set(nodeRids)

        this.sdk.actions.edit(rid, document => {
            const expansion: ConstellationSDK.Expansion = {}

            for (const group of Object.values(getCanvasNodes(document.nodes))) {
                const members = group.members.filter(node => node.groupRid && leaving.has(node.rid))

                if (!members.length)
                    continue

                const from      = { ...group.position }
                const positions = getPositions(document, members.map(node => node.rid), [group.rid])

                for (const member of members) {
                    delete member.groupRid
                    member.position = positions[member.rid]

                    expansion[member.rid] = {
                        from,
                        hop: 0,
                    }
                }
            }

            document.expansion = expansion
            document.isDirty   = true
        })
    }



    // Positions are the canvas nodes': a group's objects move together.
    public setPositions(rid: Constellation.Rid, positions: Positions): void {

        this.sdk.actions.edit(rid, document => {
            for (const node of Object.values(document.nodes)) {
                const position = positions[getCanvasRid(node)]

                if (position)
                    document.reducers.layout.node.setPosition(document, node.rid, position)
            }
        })
    }



    public arrange(rid: Constellation.Rid, layout: Layout): void {

        const { nodes, edges, selection } = this.sdk.state.documents[rid]

        const layoutNodes = Object.values(getCanvasNodes(nodes)).map(node => ({
            ...node,
            size: NODE_SIZE,
            type: node.members[0].object.objectTypeRid,
        }))

        const canvasEdges = Object.values(getCanvasEdges(nodes, edges))
        const selected    = new Set(selection.map(id => getCanvasRid(nodes[id])))

        this.setPositions(rid, arrange(layout, layoutNodes, canvasEdges, selected))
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
                anchors.add(getCanvasRid(placed[b]))
            }
            else if (!placed[b]) {
                layer.push(link.b)
                parents[b] ??= placed[a].rid
                anchors.add(getCanvasRid(placed[a]))
            }
        }

        // The links left join objects already on the canvas, or an object to itself.
        if (!layer.length && !next.length)
            break

        // Nothing on the canvas leads to these links, so one of their own objects does.
        if (!layer.length) {
            const [id] = insertNodes(document, [next[0].a])

            placed[Wayfinder.key(next[0].a)] = document.nodes[id]
            continue
        }

        const inserted = insertNodes(document, layer, [...anchors])

        for (const id of inserted) {
            const node = document.nodes[id]
            const key  = Wayfinder.key(node.object)

            placed[key] = node
            expansion[getCanvasRid(node)] = {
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

    const groupRids = createGroupRids(additions.values())
    const nodes     = Array.from(additions.values(), object => ({
        rid:      Constellation.Node.createRid(),
        groupRid: groupRids[object.objectTypeRid],
        object,
    }))

    const canvasRids = new Set(nodes.map(node => node.groupRid ?? node.rid))
    const positions  = getPositions(document, [...canvasRids], anchors)

    for (const node of nodes) {
        document.reducers.node.add(document, {
            ...node,
            position: { ...positions[node.groupRid ?? node.rid] },
        })

        selected.add(node.rid)
    }

    return [...selected]
}



function createGroupRids(objects: Iterable<Ontology.Object.Reference>) {

    const counts: Record<Ontology.ObjectType.Rid, number> = {}

    for (const { objectTypeRid } of objects)
        counts[objectTypeRid] = (counts[objectTypeRid] ?? 0) + 1

    const groupRids: Record<Ontology.ObjectType.Rid, Constellation.Group.Rid> = {}

    for (const objectTypeRid of Foundations.getKeys(counts))
        if (counts[objectTypeRid] > MAX_UNGROUPED_OBJECTS)
            groupRids[objectTypeRid] = Constellation.Group.createRid()

    return groupRids
}



// Where new canvas nodes go: around the node they came from, or as a block to the right of the graph.
function getPositions(
    document: ConstellationSDK.Document,
    rids:     Graph.Node.Rid[],
    anchors:  Graph.Node.Rid[],
): Positions {

    const canvasNodes = getCanvasNodes(document.nodes)

    const placed = Object.values(canvasNodes)
    const count  = rids.length
    const origin = canvasNodes[anchors[0]]?.position ?? {
        x: 0,
        y: 0,
    }

    const positions: Positions = {}

    if (anchors.length === 2 && count === 1) {
        const other = canvasNodes[anchors[1]].position

        positions[rids[0]] = {
            x: (origin.x + other.x) / 2,
            y: Math.min(origin.y, other.y) - 190,
        }

        return positions
    }

    if (anchors.length === 1 && count > 4 && count <= MAX_RING_NODES) {
        // Leave the incoming side free when expanding a node in an existing graph.
        const span   = placed.length <= 1 ? 2 * Math.PI : 1.5 * Math.PI
        const radius = Math.max(236, count * 132 / span)

        for (const [index, rid] of rids.entries()) {
            const angle = span * ((index + 0.5) / count - 0.5)

            positions[rid] = {
                x: origin.x + radius * 1.35 * Math.cos(angle),
                y: origin.y + radius * Math.sin(angle),
            }
        }

        return positions
    }

    const left  = placed.reduce((x, node) => Math.max(x, node.position.x + 260), origin.x)
    const block = getRankBlock(count, NODE_STEP)

    for (const [index, rid] of rids.entries()) {
        const { x, y } = block.positions[index]

        positions[rid] = {
            x: left + x,
            y: origin.y + y - block.size.y / 2,
        }
    }

    return positions
}
