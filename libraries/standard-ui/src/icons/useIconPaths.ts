import { useEffect, useState } from 'react'
import { getIconPaths, loadIconPaths } from './iconLoader'
import type { IconDrawing, PathIconName } from './types'

interface IconLoadResult {
    key: string
    paths?: readonly string[]
    failed?: boolean
}

export function useIconPaths(name: PathIconName, drawing: IconDrawing) {
    const key = `${drawing}:${name}`
    const [result, setResult] = useState<IconLoadResult>(() => ({
        key,
        paths: getIconPaths(name, drawing),
    }))

    useEffect(() => {
        const cached = getIconPaths(name, drawing)

        if (cached) {
            setResult(current => {
                if (current.key === key && current.paths === cached) {
                    return current
                }

                return { key, paths: cached }
            })

            return
        }

        let active = true

        loadIconPaths(name, drawing)
            .then(paths => {
                if (active) {
                    setResult({ key, paths })
                }
            })
            .catch(error => {
                console.error(`[standard-ui] Could not load Blueprint icon '${name}' (${drawing}).`, error)

                if (active) {
                    setResult({ key, failed: true })
                }
            })

        return () => {
            active = false
        }
    }, [name, drawing, key])

    const current = result.key === key ? result : undefined
    const paths = current?.paths ?? getIconPaths(name, drawing)

    return {
        paths,
        failed: current?.failed ?? false,
    }
}
