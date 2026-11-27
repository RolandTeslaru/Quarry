import { useEffect, useState } from 'react'

const TICK_MS = 1_000

/** Now, in ms, renewed every second while `ticking`: what a running clock or a growing bar reads. */
export function useNow(ticking: boolean): number {
    const [now, setNow] = useState(Date.now)

    useEffect(() => {
        if (!ticking)
            return

        const interval = setInterval(() => setNow(Date.now()), TICK_MS)

        return () => clearInterval(interval)
    }, [ticking])

    return now
}
