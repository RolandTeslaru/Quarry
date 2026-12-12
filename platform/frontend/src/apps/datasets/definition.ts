import type { App } from '@/AppKit'

/** Dataset Viewer: a home listing datasets, and one dataset's rows, schema and files. */
export const datasetsApp: App.Definition = {
    id:           'datasets',
    label:        'Dataset Viewer',
    description:  "Versioned tables: upload files or sync them from sources, then browse every version's rows, schema and files.",
    glyph: {
        illustration: 'datasetFlat',
        tile:         'bg-sky-500/15',
    },
    to:           '/datasets',
    inNavigation: false,
    home: {
        tint: '--color-sky-600',
        wave: { speed: 0.04, frequency: 1.4, amplitude: 0.22 },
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
