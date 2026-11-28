import { Forge } from '@quarry/shared/domain'
import type { App } from '@/AppKit'

/** Forge: the builds of datasets — who started them, what they build, how they went. */
export const forgeApp: App.Definition = {
    id:           'forge',
    label:        'Forge',
    description:  'Builds of your datasets: each one runs the transforms that produce them, in dependency order.',
    glyph: {
        illustration: 'anvil',
        small:        'anvilSmall',
        tile:         'bg-red-500/15',
    },
    to:           '/forge',
    inNavigation: true,
    home: {
        tint: '--color-red-600',
        wave: { speed: 0.05, frequency: 1.6, amplitude: 0.24 },
    },
    opens: {},
    opensDialog: {
        // A schedule has no page: it opens in its editor.
        schedule: async rid => {
            const { ForgeSDK } = await import('@/SDKs/ForgeSDK/sdk')

            const schedule = await ForgeSDK.fetch(ForgeSDK.query.schedule(Forge.Schedule.Rid.parse(rid)))

            ForgeSDK.dialogs.schedule.openEdit(schedule)
        },
    },
}
