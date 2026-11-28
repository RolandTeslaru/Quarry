import { Foundations, type Forge } from '@quarry/shared/domain'

/** The times a schedule offers, as docs/design/schedules.md §3 lists them: each writes its cron. */
export const SCHEDULE_PRESETS = {
    'hourly':    { label: 'Every hour',                      cron: '0 * * * *' },
    'six-hours': { label: 'Every 6 hours',                   cron: '0 */6 * * *' },
    'daily':     { label: 'Every day at 03:00',              cron: '0 3 * * *' },
    'weekly':    { label: 'Every Monday at 09:00',           cron: '0 9 * * 1' },
    'weekdays':  { label: 'Weekdays at 07:30',               cron: '30 7 * * 1-5' },
    'monthly':   { label: 'The 1st of the month at 00:00',   cron: '0 0 1 * *' },
} as const

export type SchedulePreset = keyof typeof SCHEDULE_PRESETS

export const SCHEDULE_EVENTS: Record<Forge.Schedule.Trigger.Event, string> = {
    'dataset-updated': 'Updated',
    'dataset-built':   'Built',
}

/** The preset that writes this cron, if one does. */
export function getPreset(cron: string): SchedulePreset | undefined {
    return Foundations.getKeys(SCHEDULE_PRESETS).find(preset => SCHEDULE_PRESETS[preset].cron === cron)
}

/** When it fires, as people say it: "Every day at 03:00 · Europe/Bucharest", "When 2 datasets are updated". */
export function getTriggerLabel(trigger: Forge.Schedule.Trigger): string {
    if (trigger.type === 'event') {
        const count = trigger.datasetRids.length
        const subject = count === 1 ? 'a dataset is' : `any of ${count} datasets is`
        const verb = trigger.event === 'dataset-updated' ? 'updated' : 'built'

        return `When ${subject} ${verb}`
    }

    const preset = getPreset(trigger.cron)
    const when = preset ? SCHEDULE_PRESETS[preset].label : trigger.cron

    return `${when} · ${trigger.timeZone}`
}
