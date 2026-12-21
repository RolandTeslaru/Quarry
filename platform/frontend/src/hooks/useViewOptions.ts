import { useState } from 'react'

export type ShowAs   = 'icons' | 'list'
export type ViewSize = 'default' | 'sm'

export interface ViewOptionsState {
    showAs:      ShowAs
    setShowAs:   (value: ShowAs) => void
    viewSize:    ViewSize
    setViewSize: (value: ViewSize) => void
}



export function useViewOptions(storageKey: string, initial: ShowAs): ViewOptionsState {

    const [showAs, setShowAsState]     = useState(() => readShowAs(storageKey, initial))
    const [viewSize, setViewSizeState] = useState(() => readViewSize(storageKey))

    function setShowAs(value: ShowAs) {
        setShowAsState(value)
        write(`${storageKey}.show-as`, value)
    }

    function setViewSize(value: ViewSize) {
        setViewSizeState(value)
        write(`${storageKey}.view-size`, value)
    }

    return {
        showAs,
        setShowAs,
        viewSize,
        setViewSize,
    }
}



function readShowAs(storageKey: string, initial: ShowAs): ShowAs {
    const value = read(`${storageKey}.show-as`)

    return value === 'list' || value === 'icons' ? value : initial
}



function readViewSize(storageKey: string): ViewSize {
    return read(`${storageKey}.view-size`) === 'sm' ? 'sm' : 'default'
}



function read(key: string): string | null {
    try {
        return localStorage.getItem(key)
    } catch {
        // Browsers can block site storage.
        return null
    }
}



function write(key: string, value: string): void {
    try {
        localStorage.setItem(key, value)
    } catch {
        // The choice still lasts until reload.
    }
}
