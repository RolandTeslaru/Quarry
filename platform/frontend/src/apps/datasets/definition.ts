import type { App } from '@/AppKit'

/** Dataset Viewer: a home listing datasets, and one dataset's rows, schema and files. */
export const datasetsApp: App.Definition = {
    id:           'datasets',
    label:        'Dataset Viewer',
    description:  'A versioned record of each dataset’s contents, schema and transaction history.',
    glyph: {
        illustration: 'datasetFlat',
        tile:         'bg-sky-500/15',
    },
    to:           '/datasets',
    inNavigation: false,
    home: {
        tint: '--color-sky-600',
    },
    opens: {
        dataset: rid => ({ to: '/datasets/$rid', params: { rid } }),
    },
    creates: {
        dataset: {
            label: 'Dataset',
            open:  async parentRid => {
                const { DatasetsSDK } = await import('@/SDKs/DatasetsSDK/sdk')

                DatasetsSDK.dialogs.dataset.openCreateFromFile({ parentRid })
            },
        },
    },
}
