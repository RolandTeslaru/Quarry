import type { App } from '@/AppKit'

export const constellationApp: App.Definition = {
    id:           'constellation',
    label:        'Constellation',
    description:  'A graph workspace for tracing relationships between individual objects in the ontology.',
    glyph: {
        illustration: 'constellationFlat',
        tile:         'bg-blue-500/15',
    },
    to:           '/constellation',
    group:        'Ontology',
    home: {
        tint: '--color-cyan-600',
    },
    opens: {
        'constellation': rid => ({
            to:     '/constellation/$rid',
            params: { rid },
        }),
    },
    createsLabel: 'Search',
    creates: {
        'constellation': {
            label: 'Constellation',
            open:  async parentRid => {
                const { ConstellationSDK } = await import('@/SDKs/ConstellationSDK/sdk')

                ConstellationSDK.dialogs.constellation.openCreate({ parentRid })
            },
        },
    },
}
