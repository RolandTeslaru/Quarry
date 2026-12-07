import type { App } from '@/AppKit'

/** Object Explorer: search the ontology's objects and narrow them down, filter by filter. A shell for now. */
export const objectExplorerApp: App.Definition = {
    id:           'object-explorer',
    label:        'Object Explorer',
    description:  'Search the ontology’s objects and narrow them down, filter by filter, then save the explorations you build.',
    glyph: {
        icon: 'th-filtered',
        tile: 'bg-orange-500/15',
        base: 'fill-orange-700 dark:fill-orange-400',
    },
    to:           '/object-explorer',
    inNavigation: true,
    home: {
        tint: '--color-orange-600',
        wave: { speed: 0.05, frequency: 1.5, amplitude: 0.24 },
    },
    opens:        {},
}
