import type { App } from '@/AppKit'

export const mediasetsApp: App.Definition = {
    id:           'mediasets',
    label:        'Mediaset Viewer',
    description:  'Versioned collections of images, documents, audio and video with metadata for each file.',
    glyph: {
        icon: 'media',
        tile: 'bg-violet-500/15',
        base: 'fill-violet-600 dark:fill-violet-400',
    },
    to:           '/mediasets',
    inNavigation: false,
    home: {
        tint: '--color-violet-600',
    },
    opens: {
        mediaset: rid => ({
            to:     '/mediasets/$rid',
            params: { rid },
        }),
    },
    creates: {
        mediaset: {
            label: 'Mediaset',
            open:  async parentRid => {
                const { MediasetsSDK } = await import('@/SDKs/MediasetsSDK/sdk')

                MediasetsSDK.dialogs.mediaset.openCreate({ parentRid })
            },
        },
    },
}
