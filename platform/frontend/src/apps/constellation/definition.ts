import type { App } from '@/AppKit'

export const constellationApp: App.Definition = {
    id:           'constellation',
    label:        'Constellation',
    description:  'Chart how objects connect: branch out from one to what it’s linked to, follow longer ways with Wayfinder, and save the graphs you build.',
    glyph: {
        icon: 'graph',
        tile: 'bg-cyan-500/15',
        base: 'fill-cyan-700 dark:fill-cyan-400',
    },
    to:           '/constellation',
    inNavigation: true,
    home: {
        tint: '--color-cyan-600',
        wave: { speed: 0.05, frequency: 1.5, amplitude: 0.24 },
    },
    opens: {
        'constellation': rid => ({
            to:     '/constellation/$rid',
            params: { rid },
        }),
    },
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
