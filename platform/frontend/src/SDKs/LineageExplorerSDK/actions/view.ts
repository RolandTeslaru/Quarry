import { getViewportForBounds } from '@xyflow/react'
import type { LineageExplorer } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { prefersReducedMotion, SLIDE_MS, slideNodes } from '@/components/Graph/slide'
import type { LineageExplorerSDKImpl } from '../sdk'

const FIT = {
    minZoom:    0.1,
    maxZoom:    1.15,
    padding:    0.06,
    durationMs: SLIDE_MS,
}



/** `LineageExplorerSDK.actions.view`: how the canvas is looked at. Never saved. */
export class ViewActions extends ActionGroup<LineageExplorerSDKImpl> {

    protected readonly log = log.withContext('LineageExplorer.Actions.View')



    // Fits the graph into the part of the canvas that nothing covers.
    public fit({ animate }: { animate: boolean }): void {

        const { reactFlow, viewport } = this.sdk.runtime

        const area = viewport.current

        if (!reactFlow || !area)
            return

        const { x, y, zoom } = getViewportForBounds(
            reactFlow.getNodesBounds(reactFlow.getNodes()),
            area.clientWidth,
            area.clientHeight,
            FIT.minZoom,
            FIT.maxZoom,
            FIT.padding,
        )

        const isMoving = animate && !prefersReducedMotion()

        void reactFlow.setViewport({
            x: x + area.offsetLeft,
            y: y + area.offsetTop,
            zoom,
        }, {
            duration: isMoving ? FIT.durationMs : 0,
        })
    }



    public slideFrom(previous: LineageExplorer.Document['nodes']): void {
        // The canvas has taken the new positions by the next frame.
        window.requestAnimationFrame(() => {
            slideNodes(this.sdk.runtime.canvas.current, previous, this.sdk.document.nodes)
        })
    }
}
