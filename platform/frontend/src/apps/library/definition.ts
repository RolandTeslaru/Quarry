import type { App } from '@/AppKit'

/** Folders and projects: the workspace's file browser. */
export const libraryApp: App.Definition = {
    id:          'library',
    label:       'Library Explorer',
    description: 'A shared hierarchy of projects and folders for workspace resources.',
    glyph: {
        illustration: 'folder',
        tile:         'bg-sky-700/15',     // the blue of the folders in its home's drawing
    },
    to:          '/library',
    group:       'Workspace',
    home: {
        tint: '--color-sky-800',
    },
    opens: {
        project: rid => ({ to: '/library/$rid', params: { rid } }),
        folder:  rid => ({ to: '/library/$rid', params: { rid } }),
    },
}
