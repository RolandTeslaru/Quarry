import { getViewportForBounds } from '@xyflow/react'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { prefersReducedMotion, SLIDE_MS, slideNodes } from '@/components/Graph/slide'
import type { ConstellationSDK, ConstellationSDKImpl } from '../sdk'
import { getCanvasNodes } from '../selectors'

const FIT = {
    minZoom:    0.1,
    maxZoom:    1.15,
    padding:    0.16,
    durationMs: SLIDE_MS,
}

export class CanvasActions extends ActionGroup<ConstellationSDKImpl> {

    protected readonly log = log.withContext('Constellation.Actions.Canvas')



    // Fits the graph into the part of the canvas that nothing covers.
    public fit(): void {

        const { reactFlow, viewport } = this.sdk.runtime

        const area = viewport.current

        if (!reactFlow || !area)
            return

        const { document, arrangements } = this.sdk.state

        const { x, y, zoom } = getViewportForBounds(
            reactFlow.getNodesBounds(reactFlow.getNodes()),
            area.clientWidth,
            area.clientHeight,
            FIT.minZoom,
            FIT.maxZoom,
            FIT.padding,
        )

        // Not when it opens: only once something has moved.
        const animate = (document!.expansion || arrangements > 0) && !prefersReducedMotion()

        void reactFlow.setViewport({
            x: x + area.offsetLeft,
            y: y + area.offsetTop,
            zoom,
        }, {
            duration: animate ? FIT.durationMs : 0,
        })
    }



    public slideFrom(previous: ConstellationSDK.OpenConstellation['nodes']): void {
        // The canvas has taken the new positions by the next frame.
        window.requestAnimationFrame(() => {
            const { nodes } = this.sdk.state.document!

            slideNodes(this.sdk.runtime.canvas.current, getCanvasNodes(previous), getCanvasNodes(nodes))
        })
    }
}
