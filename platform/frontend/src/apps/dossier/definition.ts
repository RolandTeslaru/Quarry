import type { App } from '@/AppKit'

export const dossierApp: App.Definition = {
    id:           'dossier',
    label:        'Dossier',
    description:  'Write and organize rich text documents in your projects.',
    glyph: {
        icon: 'git-repo',
        tile: 'bg-indigo-500/15',
        base: 'fill-indigo-500',
    },
    to:           '/dossier',
    group:        'Workspace',
    home: {
        tint: '--color-indigo-600',
    },
    opens: {
        dossier: rid => ({
            to:     '/dossier/$rid',
            params: { rid },
        }),
    },
    createsLabel: 'Documents',
    creates: {
        dossier: {
            label: 'Dossier',
            open:  async parentRid => {
                const { DossierSDK } = await import('@/SDKs/DossierSDK/sdk')

                DossierSDK.dialogs.dossier.openCreate({ parentRid })
            },
        },
    },
}
