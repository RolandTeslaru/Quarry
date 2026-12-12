import { useSyncExternalStore } from 'react'



export function useDocumentTheme(): 'light' | 'dark' {
    return useSyncExternalStore(subscribeToThemeClass, readThemeClass, () => 'light')
}



function readThemeClass(): 'light' | 'dark' {
    return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}



function subscribeToThemeClass(onChange: () => void): () => void {

    const observer = new MutationObserver(onChange)

    observer.observe(document.documentElement, {
        attributes:      true,
        attributeFilter: ['class'],
    })

    return () => observer.disconnect()
}
