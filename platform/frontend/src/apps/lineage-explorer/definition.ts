import type { App } from '@/AppKit'

/** Lineage Explorer: saved explorations of how resources feed each other. */
export const lineageExplorerApp: App.Definition = {
    id:           'lineage-explorer',
    label:        'Lineage Explorer',
    description:  'A dependency graph that traces how data flows between resources on a branch.',
    glyph: {
        illustration: 'lineageFlat',
        tile:         'bg-blue-500/15',
    },
    to:           '/lineage-explorer',
    inNavigation: true,
    home: {
        tint: '--color-blue-600',
    },
    opens: {
        'lineage-exploration': rid => ({ to: '/lineage-explorer/$rid', params: { rid } }),
    },
    creates: {
        'lineage-exploration': {
            label: 'Lineage exploration',
            open:  async parentRid => {
                const { LineageExplorerSDK } = await import('@/SDKs/LineageExplorerSDK/sdk')

                LineageExplorerSDK.dialogs.exploration.openCreate({ parentRid })
            },
        },
    },
}
