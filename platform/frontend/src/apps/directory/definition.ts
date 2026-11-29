import type { App } from '@/AppKit'

/** Directory: the workspace's people — who they are, and how to reach them. */
export const directoryApp: App.Definition = {
    id:           'directory',
    label:        'Directory',
    description:  'Everyone in this workspace, and the accounts Quarry works as: who they are and how to reach them.',
    glyph: {
        icon: 'people',
        tile: 'bg-orange-500/15',
        base: 'fill-orange-600',
    },
    to:           '/directory',
    inNavigation: true,
    home: {
        tint: '--color-orange-600',
        wave: { speed: 0.04, frequency: 1.3, amplitude: 0.2 },
    },
    opens: {},
}
