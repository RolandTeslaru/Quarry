import type { App } from '@/AppKit'

/** Architecture: Quarry described from its own running parts. For now, its database's schema map. */
export const architectureApp: App.Definition = {
    id:           'architecture',
    label:        'Architecture',
    description:  'How Quarry is built, read from Quarry itself: every table in its database and what each one references.',
    glyph: {
        icon: 'database',
        tile: 'bg-emerald-500/15',
        base: 'fill-emerald-700 dark:fill-emerald-400',
    },
    to:           '/architecture',
    inNavigation: false,
    opens:        {},
}
