import type { FitViewOptions } from '@xyflow/react'
import { LineageExplorer, type Library } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { describeError, errorMessage } from '@/SDKs/api'
import { arrange, type Layout } from '@/components/Graph/layouts'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import type { LineageExplorerSDKImpl } from '../sdk'

// The canvas runs under the Dock (left) and the nav and toolbar (top): fit inside them.
const FIT_VIEW_OPTIONS = {
    padding: {
        top:    '120px',
        right:  '40px',
        bottom: '40px',
        left:   '272px',
    },
    duration: 200,
} satisfies FitViewOptions

/** `LineageExplorerSDK.actions.graph`: edits to the open exploration's canvas. Nothing is saved until Save. */
export class GraphActions extends ActionGroup<LineageExplorerSDKImpl> {

    protected readonly log = log.withContext('LineageExplorer.Actions.Graph')

    /** Brings in what feeds the node, or what it feeds, one hop away. */
    public async expand(rid: LineageExplorer.Graph.Node.Rid, direction: LineageExplorer.Document.Direction): Promise<void> {
        const document = this.sdk.document
        const resourceRid = this.sdk.selectors.node.get(document, rid).libraryResource.rid
        const request = {
            branch:         document.branch,
            depth:          1,
            includeTrashed: false,
        }

        try {
            let read: Library.API.Lineage.Get.Response

            if (direction === 'upstream')
                read = await LibrarySDK.actions.lineage.getUpstream(resourceRid, request)
            else
                read = await LibrarySDK.actions.lineage.getDownstream(resourceRid, request)

            this.sdk.setDocument(d => {
                d.reducers.lineage.addNeighbours(d, rid, direction, read.resources, this.sdk.getNodeSizes())
            })

            await this.refreshEdges()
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
            this.sdk.setDocument(d => {
                for (const resource of added)
                    d.reducers.resource.add(d, resource, this.sdk.getNodeSizes())
            })

            await this.refreshEdges()
        } catch (error) {
            this.log.error('add resources failed', describeError(error))
            NotificationSDK.toast.error("Couldn't add to the canvas", { description: errorMessage(error) })

            throw error
        }
    }

    public remove(rids: Set<LineageExplorer.Graph.Node.Rid>): void {
        this.sdk.setDocument(d => {
            for (const rid of rids)
                d.reducers.node.remove(d, rid)
        })
    }

    /** Where nodes were dropped: the canvas reports them once, when a drag stops. */
    public setPositions(positions: Record<LineageExplorer.Graph.Node.Rid, LineageExplorer.Graph.Node['position']>): void {
        this.sdk.setDocument(d => {
            d.reducers.layout.node.setPositions(d, positions)
        })
    }

    public arrange(layout: Layout): void {
        const document = this.sdk.document
        const sizes = this.sdk.getNodeSizes()

        const nodes = Object.values(document.nodes).map(node => ({
            ...node,
            size: this.sdk.selectors.layout.getSize(sizes, node.rid),
            type: node.libraryResource.type,
        }))

        const positions = arrange(layout, nodes, Object.values(document.edges), this.sdk.getSelection())

        this.sdk.setDocument(d => {
            d.reducers.layout.node.setPositions(d, positions)
        })

        // The canvas has taken the new positions by the next frame.
        window.requestAnimationFrame(() => {
            void this.sdk.runtime.reactFlow?.fitView(FIT_VIEW_OPTIONS)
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

    /** Edges are never saved: they're read again, among the nodes on the canvas, whenever nodes are added. */
    public async refreshEdges(): Promise<void> {
        const document = this.sdk.document

        const { edges } = await LibrarySDK.actions.lineage.getGraph({
            rids:   this.sdk.selectors.exploration.getResourceRids(document),
            branch: document.branch,
        })

        this.sdk.setDocument(d => {
            d.reducers.lineage.setEdges(d, edges)
        })
    }
}
