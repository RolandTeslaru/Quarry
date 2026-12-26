import type { CSSProperties } from 'react'
import type { Graph } from '@quarry/shared/domain'

type Position = Graph.Node['position']
type Nodes    = Record<Graph.Node.Rid, Pick<Graph.Node, 'position'>>

export const SLIDE_MS = 400

// A long path unfolds faster, so it never takes longer than this.
const MAX_PATH_MS = 1_600

// With `translate`, as React Flow positions nodes with `transform`.
const NODE_ENTER = `[transition:translate_400ms_ease-out_var(--delay),opacity_100ms_var(--delay)] motion-reduce:transition-none
    starting:translate-x-(--from-x) starting:translate-y-(--from-y) starting:opacity-0`

// Edges are drawn between where the nodes end up, so they wait for them.
export const EDGE_ENTER = `transition-opacity duration-200 [transition-delay:calc(var(--delay,0ms)_+_250ms)] motion-reduce:transition-none
    starting:opacity-0`



// Makes a new node slide out from the one that brought it in. React Flow has it in its place from the start.
export function getEntrance(position: Position, from: Position, delayMs = 0) {
    return {
        className: NODE_ENTER,
        style: {
            '--from-x': `${from.x - position.x}px`,
            '--from-y': `${from.y - position.y}px`,
            '--delay':  `${delayMs}ms`,
        } as CSSProperties,
    }
}



// Each hop of a path sets off as the one before it arrives.
export function getHopDelay(hop: number, hops: number): number {

    if (hops === 1)
        return 0

    return hop * Math.min(SLIDE_MS, (MAX_PATH_MS - SLIDE_MS) / (hops - 1))
}



// Slides the nodes that moved from where they were. React Flow already has them in their new places, so only the
// browser is at work. Their edges are drawn between those places, and come back as the nodes arrive.
export function slideNodes(canvas: HTMLElement | null, previous: Nodes, current: Nodes): void {

    if (!canvas || prefersReducedMotion())
        return

    const moved = new Set<string>()

    for (const element of canvas.querySelectorAll<HTMLElement>('.react-flow__node')) {
        const rid  = element.dataset.id as Graph.Node.Rid
        const from = previous[rid]?.position
        const to   = current[rid]?.position

        // One that was just added or brought back has nowhere to come from.
        if (!from || !to || (from.x === to.x && from.y === to.y))
            continue

        moved.add(rid)

        // `translate`, as React Flow positions nodes with `transform`.
        element.animate([
            { translate: `${from.x - to.x}px ${from.y - to.y}px` },
            { translate: '0px 0px' },
        ], {
            duration: SLIDE_MS,
            easing:   'ease-out',
        })
    }

    // An edge's id is its two ends. A connection's count is drawn outside its edge.
    for (const element of canvas.querySelectorAll<HTMLElement | SVGElement>('.react-flow__edge, button[data-connection]')) {
        const id = element.dataset.id ?? element.dataset.connection!

        if (id.split(':').some(rid => moved.has(rid)))
            element.animate([
                { opacity: 0 },
                { opacity: 0, offset: 0.6 },
                { opacity: 1 },
            ], SLIDE_MS)
    }
}



export function prefersReducedMotion(): boolean {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
