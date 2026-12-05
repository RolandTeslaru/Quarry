import { createContext, useContext, useState, type ReactNode } from 'react'
import { matchesSearch } from '@/hooks/useSearch'
import type { Library } from '@quarry/shared/domain'

/** The open folder: a project or folder RID, or null for the workspace's projects. */
export type Cwd = Library.Resource.Rid | null

/** How the view shows the items: cards with large icons, or rows of a list. */
export type ShowAs = 'icons' | 'list'

/** How large the view draws the items: `sm` for tight spots like pickers. */
export type ViewSize = 'default' | 'sm'

type LibraryExplorerContextValue = {
    cwd:                Cwd
    setCwd:             (cwd: Cwd) => void
    /** A non-container resource was chosen (opened, or picked in a picker). */
    onItemClick?:       (resource: Library.Resource.Base) => void
    isItemDisabled?:    (resource: Library.Resource.Base) => boolean
    searchQuery:        string
    setSearchQuery:     (value: string) => void
    treeSearchQuery:    string
    setTreeSearchQuery: (value: string) => void
    showAs:             ShowAs
    setShowAs:          (value: ShowAs) => void
    viewSize:           ViewSize
    setViewSize:        (value: ViewSize) => void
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
    children:        ReactNode
}

/**
 * Holds what every part shares: the open folder (owned by the host — a route
 * param on the page, local state in a picker), what happens on a choice, the
 * view's and tree's search text, and how the view shows the items (kept under `storageKey`).
 */
export function Root({ storageKey, cwd, setCwd, onItemClick, isItemDisabled, children }: Props) {
    const [searchQuery, setSearchQuery] = useState('')
    const [treeSearchQuery, setTreeSearchQuery] = useState('')
    const [showAs, setShowAsState] = useState(() => readShowAs(storageKey))
    const [viewSize, setViewSizeState] = useState(() => readViewSize(storageKey))

    function setShowAs(value: ShowAs) {
        setShowAsState(value)
        write(`${STORAGE_PREFIX}.${storageKey}.show-as`, value)
    }

    function setViewSize(value: ViewSize) {
        setViewSizeState(value)
        write(`${STORAGE_PREFIX}.${storageKey}.view-size`, value)
    }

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
        searchQuery,
        setSearchQuery,
        treeSearchQuery,
        setTreeSearchQuery,
        showAs,
        setShowAs,
        viewSize,
        setViewSize,
    }

    return (
        <LibraryExplorerContext.Provider value={value}>
            {children}
        </LibraryExplorerContext.Provider>
    )
}

/** Case-insensitive name match; an empty query matches everything. */
export function matchesQuery(resource: Library.Resource.Base, query: string): boolean {
    return matchesSearch(resource.name, query)
}

const STORAGE_PREFIX = 'quarry.library'

// Storage can be unavailable (private window, blocked site data): reads fall back to the
// defaults, and a choice lasts until reload.
function readShowAs(storageKey: string): ShowAs {
    return read(`${STORAGE_PREFIX}.${storageKey}.show-as`) === 'list' ? 'list' : 'icons'
}

function readViewSize(storageKey: string): ViewSize {
    return read(`${STORAGE_PREFIX}.${storageKey}.view-size`) === 'sm' ? 'sm' : 'default'
}

function read(key: string): string | null {
    try {
        return localStorage.getItem(key)
    } catch {
        return null
    }
}

function write(key: string, value: string): void {
    try {
        localStorage.setItem(key, value)
    } catch {
        // Storage unavailable: the choice lasts until reload.
    }
}
