import type { App } from '@/AppKit'

/** Directory: the workspace's people — who they are, and how to reach them. */
export const directoryApp: App.Definition = {
    id:          'directory',
    label:       'Directory',
    description: 'A registry of workspace members and service accounts, their roles and contact details.',
    glyph: {
        icon:  'people',
        tile:  'bg-teal-500/15',
        base:  'fill-teal-700 dark:fill-teal-400',
        parts: { 0: 'fill-teal-500 dark:fill-teal-600' },    // the person behind, a step back: lighter on light, darker on dark
    },
    to:          '/directory',
    group:       'Workspace',
    home: {
        tint: '--color-teal-600',
    },
    opens: {},
}
