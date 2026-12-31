import { Forge } from '@quarry/shared/domain'
import type { App } from '@/AppKit'

/** Forge: the builds of datasets — who started them, what they build, how they went. */
export const forgeApp: App.Definition = {
    id:          'forge',
    label:       'Forge',
    description: 'A distributed resource builder that organizes jobs into a DAG and runs independent jobs in parallel.',
    glyph: {
        illustration: 'anvilFlat',
        tile:         'bg-red-500/15',
    },
    to:          '/forge',
    group:       'Workspace',
    home: {
        tint: '--color-red-600',
    },
    opens: {},
    opensDialog: {
        // A schedule has no page: it opens in its editor.
        schedule: async rid => {
            const { ForgeSDK } = await import('@/SDKs/ForgeSDK/sdk')

            const schedule = await ForgeSDK.fetch(ForgeSDK.query.schedule.get(Forge.Schedule.Rid.parse(rid)))

            ForgeSDK.dialogs.schedule.openEdit(schedule)
        },
    },
}
