import { customIcons, type CustomIconName } from './custom'
import { iconLoaders } from './loaders'
import type { IconDrawing, PathIconName } from './types'

const loadedPaths = new Map<string, readonly string[]>()
const pendingPaths = new Map<string, Promise<readonly string[]>>()

export function isIconName(name: string): name is PathIconName {
    return Object.hasOwn(iconLoaders, name) || isCustomIconName(name)
}

// Ours are bundled: there from the first frame.
export function getIconPaths(name: PathIconName, drawing: IconDrawing): readonly string[] | undefined {
    if (isCustomIconName(name))
        return getCustomPaths(name, drawing)

    return loadedPaths.get(`${drawing}:${name}`)
}

export function loadIconPaths(name: PathIconName, drawing: IconDrawing): Promise<readonly string[]> {
    if (isCustomIconName(name))
        return Promise.resolve(getCustomPaths(name, drawing))

    const key = `${drawing}:${name}`
    const loaded = loadedPaths.get(key)

    if (loaded) {
        return Promise.resolve(loaded)
    }

    const pending = pendingPaths.get(key)

    if (pending) {
        return pending
    }

    const loaders = iconLoaders[name]
    const load    = loaders[drawing] ?? loaders.outline

    const request = load()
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

// None of ours has a filled drawing of its own.
function getCustomPaths(name: CustomIconName, drawing: IconDrawing) {
    return customIcons[name][drawing === 'classic' ? 'classic' : 'outline']
}
