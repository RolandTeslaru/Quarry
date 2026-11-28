import type { Forge } from '@quarry/shared/domain'

/** What a job's failure cancels, as the schedule wizard offers it and a build's page says it. */
export const ON_JOB_FAILURE_LABELS: Record<Forge.Build.FailureStrategy.OnJobFailure, string> = {
    'cancel-descendants': 'Cancel only what depends on it',
    'cancel-build':       'Cancel the whole build',
}

/** How far a target reaches, as a build's page says it. */
export const TARGET_SCOPE_LABELS: Record<Forge.Build.Target['type'], string> = {
    manual:     'Just these datasets',
    upstream:   'These and everything upstream that was out of date',
    connecting: 'Only what lies between its inputs and these',
}

/** "No retries", "1 retry", "3 retries". */
export function getRetriesLabel(count: number): string {
    if (count === 0)
        return 'No retries'

    return count === 1 ? '1 retry' : `${count} retries`
}
