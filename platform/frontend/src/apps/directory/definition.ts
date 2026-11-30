import type { App } from '@/AppKit'

/** Directory: the workspace's people — who they are, and how to reach them. */
export const directoryApp: App.Definition = {
    id:           'directory',
    label:        'Directory',
    description:  'Everyone in this workspace, and the accounts Quarry works as: who they are and how to reach them.',
    glyph: {
        icon:  'people',
        tile:  'bg-teal-500/15',
        base:  'fill-teal-700 dark:fill-teal-400',
        parts: { 0: 'fill-teal-500 dark:fill-teal-600' },    // the person behind, a step back: lighter on light, darker on dark
    },
    to:           '/directory',
    inNavigation: true,
    home: {
        tint: '--color-teal-600',
        wave: { speed: 0.04, frequency: 1.3, amplitude: 0.2 },
    },
    opens: {},
}
