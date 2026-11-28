import type { App } from '@/AppKit'

/** Ontology Studio: the ontology's object, link and action types — what the data in datasets is about. */
export const ontologyStudioApp: App.Definition = {
    id:           'ontology-studio',
    label:        'Ontology Studio',
    description:  'Model what your datasets describe: object types backed by datasets, the links between them, and the actions that change them.',
    glyph: {
        icon: 'cube',
        tile: 'bg-cyan-500/15',
        base: 'fill-cyan-600',
    },
    to:           '/ontology-studio',
    inNavigation: true,
    home: {
        tint: '--color-cyan-600',
        wave: { speed: 0.05, frequency: 1.5, amplitude: 0.24 },
    },
    // In its colours, with the icons the studio draws them with.
    typeGlyphs: {
        'link-type':   { icon: 'link', tile: 'bg-cyan-500/15', base: 'fill-cyan-600' },
        'action-type': { icon: 'take-action', tile: 'bg-cyan-500/15', base: 'fill-cyan-600' },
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
