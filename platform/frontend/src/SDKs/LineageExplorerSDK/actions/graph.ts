import { LineageExplorer, type Graph, type Library, type Ontology } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { describeError, errorMessage } from '@/SDKs/api'
import type { Layout } from '@/components/Graph/layouts'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { arrangeLineage, getReachable } from '../layout'
import type { LineageExplorerSDKImpl } from '../sdk'

type Direction = LineageExplorer.Document.Direction
type NodeRid   = LineageExplorer.Graph.Node.Rid

/** `LineageExplorerSDK.actions.graph`: edits to the open exploration's canvas. */
export class GraphActions extends ActionGroup<LineageExplorerSDKImpl> {

    protected readonly log = log.withContext('LineageExplorer.Actions.Graph')

    /** Brings in what feeds the node, what it feeds, or both, one hop away. */
    public async expand(rid: NodeRid, directions: Direction[]): Promise<void> {
        const document = this.sdk.document
        const resourceRid = this.sdk.selectors.node.get(document, rid).libraryResource.rid
        const request = {
            branch:         document.branch,
            depth:          1,
            includeTrashed: false,
        }

        try {
            const { lineage } = LibrarySDK.actions

            const reads = await Promise.all(directions.map(direction =>
                direction === 'upstream'
                    ? lineage.getUpstream(resourceRid, request)
                    : lineage.getDownstream(resourceRid, request),
            ))

            const { nodes } = this.sdk.document
            const sizes = this.sdk.getNodeSizes()

            const added = reads
                .flatMap(read => Object.values(read.resources))
                .filter(resource => !(resource.rid in nodes))

            if (added.length === 0) {
                NotificationSDK.toast.info('Nothing more to bring in')
                return
            }

            // Read before anything is added, so a link type is never drawn as a box first and as a line after.
            const { edges, definitions } = await this.readGraph([...this.getResources(), ...added])

            this.sdk.setState(state => {
                state.expandedFrom = { ...nodes[rid].position }
            })

            this.sdk.setDocument(d => {
                d.reducers.lineage.setDefinitions(d, definitions)

                for (const [index, direction] of directions.entries())
                    d.reducers.lineage.addNeighbours(d, rid, direction, reads[index].resources, sizes)

                d.reducers.lineage.setEdges(d, edges)

                // The expanded node may be a line now.
                const boxes = new Set(d.selectors.canvas.getNodes(d).map(node => node.rid))

                d.selection = d.selection.filter(rid => boxes.has(rid))
            })
        } catch (error) {
            this.log.error('expand failed', describeError(error))
            NotificationSDK.toast.error("Couldn't expand the lineage", { description: errorMessage(error) })

            throw error
        }
    }

    /** Those already on the canvas stay where they are. */
    public async addResources(resources: Library.Resource.Base[]): Promise<void> {
        const document = this.sdk.document

        const added = resources.filter(resource =>
            !this.sdk.selectors.node.has(document, LineageExplorer.Graph.Node.getRid(resource.rid)),
        )

        if (added.length === 0)
            return

        try {
            const { edges, definitions } = await this.readGraph([...this.getResources(), ...added])

            // These come from the Library, not from a node.
            this.sdk.setState({ expandedFrom: null })

            this.sdk.setDocument(d => {
                d.reducers.lineage.setDefinitions(d, definitions)

                for (const resource of added)
                    d.reducers.resource.add(d, resource, this.sdk.getNodeSizes())

                d.reducers.lineage.setEdges(d, edges)
            })
        } catch (error) {
            this.log.error('add resources failed', describeError(error))
            NotificationSDK.toast.error("Couldn't add to the canvas", { description: errorMessage(error) })

            throw error
        }
    }

    public select(rids: Iterable<NodeRid>): void {
        this.sdk.setDocument(d => {
            d.selection = [...rids]
        })
    }

    public selectAll(): void {
        this.select(this.getNodeRids())
    }

    public selectSameType(): void {
        const { nodes, selection } = this.sdk.document

        const types = new Set(selection.map(rid => nodes[rid].libraryResource.type))
        const rids = this.getNodeRids().filter(rid => types.has(nodes[rid].libraryResource.type))

        this.select(rids)
    }

    /** The selected nodes, and everything on the canvas that leads to them, that they lead to, or both. */
    public selectLineage(directions: Direction[]): void {
        const document = this.sdk.document
        const { selection } = document

        const edges = this.sdk.selectors.canvas.getEdges(document)
        const lineage = directions.flatMap(direction => [...getReachable(edges, selection, direction)])

        this.select(new Set(lineage))
    }

    public selectEnds(connectionId: Graph.Edge.Id): void {
        const { sourceRid, targetRid } = this.sdk.selectors.canvas.getConnections(this.sdk.document)[connectionId]

        this.select(new Set([sourceRid as NodeRid, targetRid as NodeRid]))
    }

    public removeConnection(connectionId: Graph.Edge.Id): void {
        const { linkTypes } = this.sdk.selectors.canvas.getConnections(this.sdk.document)[connectionId]

        this.remove(linkTypes.map(linkType => LineageExplorer.Graph.Node.getRid(linkType.rid)))
    }

    /** A connection goes with either of its ends, or its link types would be left behind as boxes. */
    public remove(rids: Iterable<NodeRid>): void {
        const document = this.sdk.document
        const removed = new Set(rids)

        for (const { sourceRid, targetRid, linkTypes } of Object.values(this.sdk.selectors.canvas.getConnections(document)))
            if (removed.has(sourceRid as NodeRid) || removed.has(targetRid as NodeRid))
                for (const linkType of linkTypes)
                    removed.add(LineageExplorer.Graph.Node.getRid(linkType.rid))

        this.sdk.setDocument(d => {
            for (const rid of removed)
                d.reducers.node.remove(d, rid)

            d.selection = d.selection.filter(rid => rid in d.nodes)
        })
    }

    public keepOnly(rids: Iterable<NodeRid>): void {
        const kept = new Set(rids)

        this.remove(this.getNodeRids().filter(rid => !kept.has(rid)))
    }

    /** Where nodes were dropped: the canvas reports them once, when a drag stops. */
    public setPositions(positions: Record<NodeRid, LineageExplorer.Graph.Node['position']>): void {
        this.sdk.setDocument(d => {
            d.reducers.layout.node.setPositions(d, positions)
        })
    }

    public arrange(layout: Layout): void {
        const document = this.sdk.document
        const sizes = this.sdk.getNodeSizes()

        const { canvas } = this.sdk.selectors

        const nodes = canvas.getNodes(document).map(node => ({
            ...node,
            size: this.sdk.selectors.layout.getSize(sizes, node.rid),
            type: node.libraryResource.type,
        }))

        const lineage = canvas.getEdges(document)
        const connections = Object.values(canvas.getConnections(document))

        const positions = arrangeLineage(layout, nodes, lineage, connections, new Set(document.selection))

        this.sdk.setDocument(d => {
            d.reducers.layout.node.setPositions(d, positions)
        })

        this.sdk.actions.view.slideFrom(document.nodes)

        // The canvas has taken the new positions by the next frame.
        window.requestAnimationFrame(() => {
            this.sdk.actions.view.fit({ animate: true })
        })
    }

    public setEdgeType(type: LineageExplorer.Document['edgeType']): void {
        this.sdk.setDocument(d => {
            d.reducers.lineage.setEdgeType(d, type)
        })
    }

    /** Reads the edges among the nodes on the other branch first, so the canvas switches in one step, or not at all. */
    public async setBranch(branch: LineageExplorer.Document['branch']): Promise<void> {
        const document = this.sdk.document

        try {
            const { edges } = await LibrarySDK.actions.lineage.getGraph({
                rids: this.sdk.selectors.exploration.getResourceRids(document),
                branch,
            })

            this.sdk.setDocument(d => {
                d.reducers.lineage.setBranch(d, branch, edges)
            })
        } catch (error) {
            this.log.error('set branch failed', describeError(error))
            NotificationSDK.toast.error("Couldn't switch the branch", { description: errorMessage(error) })

            throw error
        }
    }

    /** What the Ontology says of the object and link types among these resources. */
    public async getDefinitions(resources: Library.Resource.Base[]): Promise<LineageExplorer.Document.Definitions> {
        const rids = new Set(resources.map(resource => resource.rid))

        const objectTypeRids = resources
            .filter(resource => resource.type === 'object-type')
            .map(resource => resource.rid as Ontology.ObjectType.Rid)

        // With no object types to go by, the list would be every link type there is.
        if (objectTypeRids.length === 0)
            return { objectTypes: {}, linkTypes: {} }

        const [objectTypes, linkTypes] = await Promise.all([
            OntologySDK.actions.objectType.getMetas(objectTypeRids),
            OntologySDK.actions.linkType.getAllUsing(objectTypeRids),
        ])

        return {
            objectTypes,
            linkTypes: Object.fromEntries(
                linkTypes
                    .filter(linkType => rids.has(linkType.rid))
                    .map(linkType => [linkType.rid, linkType]),
            ),
        }
    }

    // Edges and definitions are never saved: they're read again, among the nodes on the canvas, whenever nodes are added.
    private async readGraph(resources: Library.Resource.Base[]) {
        const [{ edges }, definitions] = await Promise.all([
            LibrarySDK.actions.lineage.getGraph({
                rids:   resources.map(resource => resource.rid),
                branch: this.sdk.document.branch,
            }),
            this.getDefinitions(resources),
        ])

        return { edges, definitions }
    }

    private getResources(): Library.Resource.Base[] {
        return Object.values(this.sdk.document.nodes).map(node => node.libraryResource)
    }

    // The nodes drawn as boxes: what can be selected.
    private getNodeRids(): NodeRid[] {
        return this.sdk.selectors.canvas.getNodes(this.sdk.document).map(node => node.rid)
    }
}
