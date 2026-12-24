import type { App } from '@/AppKit'

/** Architecture: Quarry described from its own running parts. For now, its database's schema map. */
export const architectureApp: App.Definition = {
    id:          'architecture',
    label:       'Architecture',
    description: 'A live map of the tables, columns and relationships in Quarry’s database.',
    glyph: {
        icon: 'database',
        tile: 'bg-emerald-500/15',
        base: 'fill-emerald-700 dark:fill-emerald-400',
    },
    to:          '/architecture',
    group:       'Development',
    opens:       {},
}
