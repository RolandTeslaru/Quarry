import { useLayoutEffect, useRef, useState } from 'react'
import type { Graph } from '@quarry/shared/domain'
import type { ConstellationSDK } from '../../sdk'
import type { NodeDriver } from './ObjectNode'

const HOP_MS = 420
const MAX_DURATION_MS = 1_600



// Only the React Flow drivers move. Saving during an expansion always saves the final layout.
export function useExpansion(
    drivers:   NodeDriver[],
    expansion: ConstellationSDK.Expansion | undefined,
    ready:     boolean,
) {

    const played = useRef<ConstellationSDK.Expansion | undefined>(undefined)
    const [progress, setProgress] = useState<number | null>(null)

    useLayoutEffect(() => {
        if (!expansion || expansion === played.current || !ready)
            return

        played.current = expansion

        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            return

        const hops = Object.values(expansion).reduce((count, item) => Math.max(count, item.hop + 1), 0)

        if (!hops)
            return

        const duration = Math.min(HOP_MS * hops, MAX_DURATION_MS)
        const start    = performance.now()

        let frame: number

        function advance(now: number) {
            const elapsed = now - start

            if (elapsed >= duration) {
                setProgress(null)
                return
            }

            setProgress(hops * elapsed / duration)
            frame = requestAnimationFrame(advance)
        }

        setProgress(0)
        frame = requestAnimationFrame(advance)

        return () => {
            cancelAnimationFrame(frame)
            setProgress(null)
        }
    }, [expansion, ready])

    if (!expansion || progress === null)
        return drivers

    return drivers.map(driver => {
        const motion = expansion[driver.id as Graph.Node.Rid]

        if (!motion || progress >= motion.hop + 1)
            return driver

        const t        = Math.max(0, progress - motion.hop)
        const distance = 1 - (1 - t) ** 3
        const { from } = motion

        return {
            ...driver,
            position: {
                x: from.x + (driver.position.x - from.x) * distance,
                y: from.y + (driver.position.y - from.y) * distance,
            },
            dragging:  false,
            draggable: false,
            style: {
                opacity: Math.min(1, t * 4),
            },
        }
    })
}
