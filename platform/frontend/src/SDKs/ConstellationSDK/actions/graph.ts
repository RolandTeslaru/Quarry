import { Constellation, Foundations, Graph, Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { arrange, getRankBlock, type Layout } from '@/components/Graph/layouts'
import type { ConstellationSDK, ConstellationSDKImpl } from '../sdk'
import { getCanvasEdges, getCanvasNodes, getCanvasRid, getEdges, getNodesByObject } from '../selectors'

import Link      = Ontology.Link
import Wayfinder = Ontology.Wayfinder
import OObject   = Ontology.Object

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



    public addMany(objects: Iterable<OObject.Rid>): void {

        this.sdk.actions.edit(constellation => {
            constellation.selection = insertNodes(constellation, objects)
        })
    }



    public connect(links: Iterable<Link>): number {

        const all = new Map<Link.Id, Link>()

        for (const link of this.sdk.selectors.getLinks(this.sdk.state.constellation!.edges))
            all.set(Link.getId(link), link)

        const additions: Link[] = []

        for (const link of links) {
            if (all.has(Link.getId(link)))
                continue

            all.set(Link.getId(link), link)
            additions.push(link)
        }

        if (!additions.length)
            return 0

        this.sdk.actions.edit(constellation => {
            constellation.expansion = insertLinkedObjects(constellation, additions)
            constellation.edges     = getEdges(constellation.nodes, all.values())
            constellation.isDirty   = true
        })

        return additions.length
    }



    public select(nodeRids: Iterable<Graph.Node.Rid>): void {
        this.sdk.setState(state => {
            state.constellation!.selection = [...nodeRids]
        })
    }



    public selectAll(): void {
        this.select(Foundations.getKeys(this.sdk.state.constellation!.nodes))
    }



    public selectLinked({ keepSelection }: { keepSelection: boolean }): void {

        const { edges, selection } = this.sdk.state.constellation!

        const selected = new Set(selection)
        const linked   = new Set(keepSelection ? selection : [])

        for (const { sourceRid, targetRid } of Object.values(edges)) {
            if (selected.has(sourceRid))
                linked.add(targetRid)

            if (selected.has(targetRid))
                linked.add(sourceRid)
        }

        this.select(linked)
        this.sdk.actions.view.setDetails(null)
    }



    // Everything on the canvas of the types already selected.
    public selectSameType(): void {

        const { nodes, selection } = this.sdk.state.constellation!

        const types    = new Set(selection.map(id => OObject.getTypeRid(nodes[id].objectRid)))
        const sameType = Object.values(nodes).filter(node => types.has(OObject.getTypeRid(node.objectRid)))

        this.select(sameType.map(node => node.rid))
    }



    // Every object a canvas edge joins: a group has several.
    public selectEndpoints(edgeId: Graph.Edge.Id): void {

        const { nodes, edges } = this.sdk.state.constellation!

        const byObject  = getNodesByObject(nodes)
        const endpoints = new Set<Graph.Node.Rid>()

        for (const link of getCanvasEdges(nodes, edges)[edgeId].links) {
            endpoints.add(byObject[link.from].rid)
            endpoints.add(byObject[link.to].rid)
        }

        this.select(endpoints)
    }



    public remove(nodeRids: Iterable<Graph.Node.Rid>): void {

        this.sdk.actions.edit(constellation => {
            for (const nodeRid of nodeRids)
                constellation.reducers.node.remove(constellation, nodeRid)

            constellation.selection = constellation.selection.filter(id => id in constellation.nodes)
        })
    }



    public setSearches(searches: Wayfinder.Search[]): void {
        this.sdk.actions.edit(constellation => {
            constellation.searches = searches
            constellation.isDirty  = true
        })
    }



    public setEdgeType(edgeType: Constellation['edgeType']): void {
        this.sdk.actions.edit(constellation => {
            constellation.edgeType = edgeType
            constellation.isDirty  = true
        })
    }



    public group(nodeRids: Iterable<Graph.Node.Rid>): void {

        this.sdk.actions.edit(constellation => {
            const members  = Array.from(nodeRids, nodeRid => constellation.nodes[nodeRid])
            const groupRid = Constellation.Group.createRid()
            const position = { ...members[0].position }

            for (const member of members) {
                member.groupRid = groupRid
                constellation.reducers.layout.node.setPosition(constellation, member.rid, position)
            }

            constellation.isDirty = true
        })
    }



    // Any of a group's objects can leave it; the rest stay grouped.
    public ungroup(nodeRids: Iterable<Graph.Node.Rid>): void {

        const leaving = new Set(nodeRids)

        this.sdk.actions.edit(constellation => {
            const expansion: ConstellationSDK.Expansion = {}

            for (const group of Object.values(getCanvasNodes(constellation.nodes))) {
                const members = group.members.filter(node => node.groupRid && leaving.has(node.rid))

                if (!members.length)
                    continue

                const from      = { ...group.position }
                const positions = getPositions(constellation, members.map(node => node.rid), [group.rid])

                for (const member of members) {
                    delete member.groupRid
                    member.position = positions[member.rid]

                    expansion[member.rid] = {
                        from,
                        hop: 0,
                    }
                }
            }

            constellation.expansion = expansion
            constellation.isDirty   = true
        })
    }



    // Positions are the canvas nodes': a group's objects move together.
    public setPositions(positions: Positions): void {

        this.sdk.actions.edit(constellation => {
            for (const node of Object.values(constellation.nodes)) {
                const position = positions[getCanvasRid(node)]

                if (position)
                    constellation.reducers.layout.node.setPosition(constellation, node.rid, position)
            }
        })
    }



    public arrange(layout: Layout): void {

        const { nodes, edges, selection } = this.sdk.state.constellation!

        const layoutNodes = Object.values(getCanvasNodes(nodes)).map(node => ({
            ...node,
            size: NODE_SIZE,
            type: OObject.getTypeRid(node.members[0].objectRid),
        }))

        const canvasEdges = Object.values(getCanvasEdges(nodes, edges))
        const selected    = new Set(selection.map(id => getCanvasRid(nodes[id])))

        this.setPositions(arrange(layout, layoutNodes, canvasEdges, selected))
        this.sdk.actions.view.slideFrom(nodes)

        this.sdk.setState(state => {
            state.view.arrangements++
        })
    }
}



// Lay out a path one hop at a time, keeping existing positions intact.
function insertLinkedObjects(constellation: ConstellationSDK.OpenConstellation, links: Link[]) {

    const placed = getNodesByObject(constellation.nodes)
    const expansion: ConstellationSDK.Expansion = {}

    let pending = links
    let hop     = 0

    while (pending.length) {
        const next:    Link[]                              = []
        const parents: Record<OObject.Rid, Graph.Node.Rid> = {}

        const layer: OObject.Rid[] = []
        const anchors = new Set<Graph.Node.Rid>()

        for (const link of pending) {
            const { from, to } = link

            if (!placed[from] && !placed[to])
                next.push(link)
            else if (!placed[from]) {
                layer.push(from)
                parents[from] ??= placed[to].rid
                anchors.add(getCanvasRid(placed[to]))
            }
            else if (!placed[to]) {
                layer.push(to)
                parents[to] ??= placed[from].rid
                anchors.add(getCanvasRid(placed[from]))
            }
        }

        // The links left join objects already on the canvas, or an object to itself.
        if (!layer.length && !next.length)
            break

        // Nothing on the canvas leads to these links, so one of their own objects does.
        if (!layer.length) {
            const { from } = next[0]
            const [id]     = insertNodes(constellation, [from])

            placed[from] = constellation.nodes[id]
            continue
        }

        const inserted = insertNodes(constellation, layer, [...anchors])

        for (const id of inserted) {
            const node = constellation.nodes[id]

            placed[node.objectRid] = node
            expansion[getCanvasRid(node)] = {
                from: { ...constellation.nodes[parents[node.objectRid]].position },
                hop,
            }
        }

        pending = next
        hop++
    }

    return expansion
}



function insertNodes(
    constellation: ConstellationSDK.OpenConstellation,
    objects:       Iterable<OObject.Rid>,
    anchors:       Graph.Node.Rid[] = [],
) {

    const existing  = getNodesByObject(constellation.nodes)
    const selected  = new Set<Graph.Node.Rid>()
    const additions = new Set<OObject.Rid>()

    for (const objectRid of objects) {
        const node = existing[objectRid]

        if (node)
            selected.add(node.rid)
        else
            additions.add(objectRid)
    }

    if (!additions.size)
        return [...selected]

    const groupRids = createGroupRids(additions)
    const nodes     = Array.from(additions, objectRid => ({
        rid:      Constellation.Node.createRid(),
        groupRid: groupRids[OObject.getTypeRid(objectRid)],
        objectRid,
    }))

    const canvasRids = new Set(nodes.map(node => node.groupRid ?? node.rid))
    const positions  = getPositions(constellation, [...canvasRids], anchors)

    for (const node of nodes) {
        constellation.reducers.node.add(constellation, {
            ...node,
            position: { ...positions[node.groupRid ?? node.rid] },
        })

        selected.add(node.rid)
    }

    return [...selected]
}



function createGroupRids(objects: Iterable<OObject.Rid>) {

    const counts: Record<Ontology.ObjectType.Rid, number> = {}

    for (const objectRid of objects) {
        const objectTypeRid = OObject.getTypeRid(objectRid)

        counts[objectTypeRid] = (counts[objectTypeRid] ?? 0) + 1
    }

    const groupRids: Record<Ontology.ObjectType.Rid, Constellation.Group.Rid> = {}

    for (const objectTypeRid of Foundations.getKeys(counts))
        if (counts[objectTypeRid] > MAX_UNGROUPED_OBJECTS)
            groupRids[objectTypeRid] = Constellation.Group.createRid()

    return groupRids
}



// Where new canvas nodes go: around the node they came from, or as a block to the right of the graph.
function getPositions(
    constellation: ConstellationSDK.OpenConstellation,
    rids:          Graph.Node.Rid[],
    anchors:       Graph.Node.Rid[],
): Positions {

    const canvasNodes = getCanvasNodes(constellation.nodes)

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
