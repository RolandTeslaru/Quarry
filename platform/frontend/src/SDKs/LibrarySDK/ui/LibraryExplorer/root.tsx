import { createContext, useContext, useState, type ReactNode } from 'react'
import { useViewOptions, type ViewOptionsState } from '@/hooks/useViewOptions'
import { matchesSearch } from '@/hooks/useSearch'
import type { Library } from '@quarry/shared/domain'

/** The open folder: a project or folder RID, or null for the workspace's projects. */
export type Cwd = Library.Resource.Rid | null

export type { ShowAs, ViewSize } from '@/hooks/useViewOptions'

type LibraryExplorerContextValue = ViewOptionsState & {
    cwd:                Cwd
    setCwd:             (cwd: Cwd) => void
    /** A non-container resource was chosen (opened, or picked in a picker). */
    onItemClick?:       (resource: Library.Resource.Base) => void
    isItemDisabled?:    (resource: Library.Resource.Base) => boolean
    /** Choosing several: items are ticked, not opened, and these are. */
    ticked?:            ReadonlySet<Library.Resource.Rid>
    searchQuery:        string
    setSearchQuery:     (value: string) => void
    treeSearchQuery:    string
    setTreeSearchQuery: (value: string) => void
}

const LibraryExplorerContext = createContext<LibraryExplorerContextValue | null>(null)

export function useLibraryExplorer() {
    const context = useContext(LibraryExplorerContext)

    if (!context)
        throw new Error('Library explorer parts must be rendered inside LibraryExplorer.Root')

    return context
}

interface Props {
    /**
     * Whose choices of how to show the items these are, kept per browser: every explorer
     * with the same key shares them ('explorer' for the app, 'picker' for the selector dialog).
     */
    storageKey:      string
    cwd:             Cwd
    setCwd:          (cwd: Cwd) => void
    onItemClick?:    (resource: Library.Resource.Base) => void
    isItemDisabled?: (resource: Library.Resource.Base) => boolean
    ticked?:         ReadonlySet<Library.Resource.Rid>
    children:        ReactNode
}

/**
 * Holds what every part shares: the open folder (owned by the host — a route
 * param on the page, local state in a picker), what happens on a choice, the
 * view's and tree's search text, and how the view shows the items (kept under `storageKey`).
 */
export function Root({ storageKey, cwd, setCwd, onItemClick, isItemDisabled, ticked, children }: Props) {
    const [searchQuery, setSearchQuery]         = useState('')
    const [treeSearchQuery, setTreeSearchQuery] = useState('')

    const view = useViewOptions(`quarry.library.${storageKey}`, 'icons')

    // Opening another folder starts its search afresh.
    function openFolder(next: Cwd) {
        setSearchQuery('')
        setCwd(next)
    }

    const value: LibraryExplorerContextValue = {
        cwd,
        setCwd: openFolder,
        onItemClick,
        isItemDisabled,
        ticked,
        searchQuery,
        setSearchQuery,
        treeSearchQuery,
        setTreeSearchQuery,
        ...view,
    }

    return (
        <LibraryExplorerContext value={value}>
            {children}
        </LibraryExplorerContext>
    )
}

/** Case-insensitive name match; an empty query matches everything. */
export function matchesQuery(resource: Library.Resource.Base, query: string): boolean {
    return matchesSearch(resource.name, query)
}
