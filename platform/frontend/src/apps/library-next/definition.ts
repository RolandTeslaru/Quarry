import { linkOptions } from '@tanstack/react-router'
import type { Library } from '@quarry/shared/domain'
import type { App } from '@/AppKit'
import { libraryApp } from '@/apps/library/definition'

// Both layouts open resources as Library, so they share the same audit history.
export const libraryNextApp: App.Definition = {
    ...libraryApp,
    label:        'Library Explorer Next',
    to:           '/library-next',
    inNavigation: false,
    opens: {
        project: getFolderRoute,
        folder:  getFolderRoute,
    },
}



export function getFolderRoute(rid: Library.Resource.Rid) {
    return linkOptions({
        to:     '/library-next/$rid',
        params: { rid },
    })
}
