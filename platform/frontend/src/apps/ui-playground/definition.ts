import type { App } from '@/AppKit'

/** UI playground: where interface ideas are tried before they go into standard-ui. */
export const uiPlaygroundApp: App.Definition = {
    id:          'ui-playground',
    label:       'UI playground',
    description: 'Try out interface ideas with sample data before they’re built into the other apps.',
    glyph: {
        icon: 'lab-test',
        tile: 'bg-lime-500/15',
        base: 'fill-lime-600 dark:fill-lime-400',
    },
    to:          '/ui-playground',
    group:       'Development',
    opens:       {},
}
