import type { App } from '@/AppKit'

export const objectExplorerApp: App.Definition = {
    id:           'object-explorer',
    label:        'Object Explorer',
    description:  'A workspace for identifying sets of ontology objects that share specific properties.',
    glyph: {
        illustration: 'objectExplorerFlat',
        tile:         'bg-blue-500/15',
    },
    to:           '/object-explorer',
    group:        'Ontology',
    home: {
        tint: '--color-blue-600',
    },
    opens: {
        'object-exploration': rid => ({
            to:     '/object-explorer/$rid',
            params: { rid },
        }),
    },
    createsLabel: 'Search',
    creates: {
        'object-exploration': {
            label: 'Object exploration',
            open:  async parentRid => {
                const { ObjectExplorerSDK } = await import('@/SDKs/ObjectExplorerSDK/sdk')

                ObjectExplorerSDK.dialogs.exploration.openCreate({ parentRid })
            },
        },
    },
}
