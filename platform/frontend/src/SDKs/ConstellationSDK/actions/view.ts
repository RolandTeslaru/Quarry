import { getViewportForBounds } from '@xyflow/react'
import type { Graph } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import type { ConstellationSDK, ConstellationSDKImpl } from '../sdk'
import { getCanvasNodes } from '../selectors'

const FIT = {
    minZoom:    0.1,
    maxZoom:    1.15,
    padding:    0.16,
    durationMs: 300,
}

export class ViewActions extends ActionGroup<ConstellationSDKImpl> {

    protected readonly log = log.withContext('Constellation.Actions.View')



    public setSidebar(open: boolean): void {
        this.sdk.setState(state => {
            state.view.sidebar = open
        })
    }



    public setDetails(details: ConstellationSDK.View['details']): void {
        this.sdk.setState(state => {
            state.view.details = details
        })
    }


    // Fits the graph into the part of the canvas that nothing covers.
    public fit(): void {

        const { reactFlow, viewport } = this.sdk.runtime

        const area = viewport.current

        if (!reactFlow || !area)
            return

        const { nodes, expansion } = this.sdk.state.constellation!

        const canvasNodes = getCanvasNodes(nodes)

        // To the destinations, even when React Flow is still drawing the nodes at their origins.
        const destinations = reactFlow.getNodes().map(node => {
            const id       = node.id as Graph.Node.Rid
            const internal = reactFlow.getInternalNode(id)

            if (!expansion?.[id] || !internal || !canvasNodes[id])
                return node

            return {
                ...internal,
                internals: {
                    ...internal.internals,
                    positionAbsolute: canvasNodes[id].position,
                },
            }
        })

        const { x, y, zoom } = getViewportForBounds(
            reactFlow.getNodesBounds(destinations),
            area.clientWidth,
            area.clientHeight,
            FIT.minZoom,
            FIT.maxZoom,
            FIT.padding,
        )

        const animate = expansion && !window.matchMedia('(prefers-reduced-motion: reduce)').matches

        void reactFlow.setViewport({
            x: x + area.offsetLeft,
            y: y + area.offsetTop,
            zoom,
        }, {
            duration: animate ? FIT.durationMs : 0,
        })
    }
}
