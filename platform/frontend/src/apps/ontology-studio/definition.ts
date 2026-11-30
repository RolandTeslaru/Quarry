import type { App } from '@/AppKit'

/** Ontology Studio: the ontology's object, link and action types — what the data in datasets is about. */
export const ontologyStudioApp: App.Definition = {
    id:           'ontology-studio',
    label:        'Ontology Studio',
    description:  'Model what your datasets describe: object types backed by datasets, the links between them, and the actions that change them.',
    glyph: {
        icon:  'cube',
        tile:  'bg-blue-500/15',
        base:  'fill-blue-700 dark:fill-blue-500',
        parts: {                                             // top and left face lighter; the right stays dark
            0: 'fill-blue-300 dark:fill-blue-200',
            1: 'fill-blue-400',
        },
    },
    to:           '/ontology-studio',
    inNavigation: true,
    home: {
        tint: '--color-blue-600',
        wave: { speed: 0.05, frequency: 1.5, amplitude: 0.24 },
    },
    // In its blues, shaded like the cube, with the icons the studio draws them with.
    typeGlyphs: {
        'link-type': {
            icon:  'link',
            tile:  'bg-blue-500/15',
            base:  'fill-blue-700 dark:fill-blue-500',      // the upper link
            parts: {
                0: 'fill-blue-400',                          // the lower link
                2: 'fill-blue-300 dark:fill-blue-200',       // the bar between them
            },
        },
        'action-type': {
            icon:  'take-action',
            tile:  'bg-blue-500/15',
            base:  'fill-blue-700 dark:fill-blue-500',      // the gavel
            parts: {
                0: 'fill-blue-300 dark:fill-blue-200',       // the strike lines
                1: 'fill-blue-300 dark:fill-blue-200',
                2: 'fill-blue-400',                          // the block
            },
        },
    },
    opens: {
        'object-type': rid => ({ to: '/ontology-studio/object-types/$rid', params: { rid } }),
        'link-type':   rid => ({ to: '/ontology-studio/link-types/$rid', params: { rid } }),
    },
    createsLabel: 'Ontology',
    creates: {
        'object-type': {
            label: 'Object type',
            open:  async parentRid => {
                const { OntologySDK } = await import('@/SDKs/OntologySDK/sdk')

                OntologySDK.dialogs.objectType.openCreate({ parentRid })
            },
        },
        'link-type': {
            label: 'Link type',
            open:  async parentRid => {
                const { OntologySDK } = await import('@/SDKs/OntologySDK/sdk')

                OntologySDK.dialogs.linkType.openCreate({ parentRid })
            },
        },
        'action-type': {
            label: 'Action type',
            open:  async parentRid => {
                const { OntologySDK } = await import('@/SDKs/OntologySDK/sdk')

                OntologySDK.dialogs.actionType.openCreate({ parentRid })
            },
        },
    },
}
