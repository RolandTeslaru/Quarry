import { customIcons, type CustomIconName } from './custom'
import { iconLoaders } from './loaders'
import type { IconGrid, PathIconName } from './types'

const loadedPaths = new Map<string, readonly string[]>()
const pendingPaths = new Map<string, Promise<readonly string[]>>()

export function isIconName(name: string): name is PathIconName {
    return Object.hasOwn(iconLoaders, name) || isCustomIconName(name)
}

// Ours are bundled: there from the first frame.
export function getIconPaths(name: PathIconName, grid: IconGrid): readonly string[] | undefined {
    if (isCustomIconName(name))
        return customIcons[name][grid]

    return loadedPaths.get(`${grid}:${name}`)
}

export function loadIconPaths(name: PathIconName, grid: IconGrid): Promise<readonly string[]> {
    if (isCustomIconName(name))
        return Promise.resolve(customIcons[name][grid])

    const key = `${grid}:${name}`
    const loaded = loadedPaths.get(key)

    if (loaded) {
        return Promise.resolve(loaded)
    }

    const pending = pendingPaths.get(key)

    if (pending) {
        return pending
    }

    const request = iconLoaders[name][grid]()
        .then(module => {
            loadedPaths.set(key, module.default)
            return module.default
        })
        .finally(() => {
            pendingPaths.delete(key)
        })

    pendingPaths.set(key, request)

    return request
}

function isCustomIconName(name: string): name is CustomIconName {
    return Object.hasOwn(customIcons, name)
}
