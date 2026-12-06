import { Badge } from '@quarry/standard-ui/foundations/Badge'
import { Icon } from '@quarry/standard-ui/icons'
import { CodeWorkspace } from '@quarry/shared/domain'
import { ListView } from '@/components/ListView'
import { ago, dateTime } from '@/utils/format'
import { CHECK_RUN_STATUSES, CHECK_STEP_STATUSES } from '../constants'

import CI = CodeWorkspace.CI

interface CheckRunTableProps {
    checkRuns: CI.Check.Run[]
}

/** A workspace's check runs, newest first; each row opens to its steps and their logs, sliding open under it. */
export function CheckRunTable({ checkRuns }: CheckRunTableProps) {
    // Inset from the card's edges, as the stripes are rounded.
    return (
        <div className='p-2'>
            <ListView.Root onCard>
                <ListView.Header>
                    <ListView.Column className='w-8'><span className='sr-only'>Open</span></ListView.Column>
                    <ListView.Column className='w-32'>Status</ListView.Column>
                    <ListView.Column>Branch</ListView.Column>
                    <ListView.Column className='w-24'>Commit</ListView.Column>
                    <ListView.Column className='w-32'>Pushed</ListView.Column>
                    <ListView.Column className='w-28'>Took</ListView.Column>
                </ListView.Header>

                {checkRuns.map(run => (
                    <ListView.Collapsible.Root key={run.rid} className='group/run'>
                        <ListView.Collapsible.Trigger>
                            <ListView.Cell>
                                <Icon
                                    name='chevron-right'
                                    className='text-muted-foreground transition-transform group-data-[state=open]/run:rotate-90'
                                />
                            </ListView.Cell>
                            <ListView.Cell>
                                <CheckRunStatus status={run.status} />
                            </ListView.Cell>
                            <ListView.Cell>{run.branch}</ListView.Cell>
                            <ListView.Cell secondary className='font-mono'>{run.commit.slice(0, 7)}</ListView.Cell>
                            <ListView.Cell secondary title={dateTime(run.createdAt)}>{ago(run.createdAt)}</ListView.Cell>
                            <ListView.Cell secondary>{getRunDuration(run)}</ListView.Cell>
                        </ListView.Collapsible.Trigger>

                        <ListView.Collapsible.Content colSpan={6}>
                            <CheckRunSteps run={run} />
                        </ListView.Collapsible.Content>
                    </ListView.Collapsible.Root>
                ))}
            </ListView.Root>
        </div>
    )
}

interface CheckRunStatusProps {
    status: CI.Check.Run.Status
}

function CheckRunStatus({ status }: CheckRunStatusProps) {
    const look = CHECK_RUN_STATUSES[status]

    return (
        <Badge variant={look.variant}>
            <Icon name={look.icon} />
            {look.label}
        </Badge>
    )
}

interface CheckRunStepsProps {
    run: CI.Check.Run
}

/**
 * Each step, a smaller list inside the run's: its status, how long it took, its exit code. One with output opens to it,
 * as the run opens to its steps.
 */
function CheckRunSteps({ run }: CheckRunStepsProps) {
    return (
        <div className='flex flex-col gap-2 pr-2 pb-2 pl-8'>
            {run.failure && (
                <p className='text-sm text-destructive'>
                    <span className='font-medium'>{run.failure.step}:</span> {run.failure.message}
                </p>
            )}

            <ListView.Root size='sm' onCard>
                {run.steps.map((step, index) => step.log
                    ? (
                        <ListView.Collapsible.Root key={index} className='group/step'>
                            <ListView.Collapsible.Trigger>
                                <StepCells step={step} openable />
                            </ListView.Collapsible.Trigger>
                            <ListView.Collapsible.Content colSpan={5}>
                                <pre className='mx-2 mt-1 mb-2 max-h-80 overflow-auto rounded-md bg-background p-3 font-mono text-xs whitespace-pre-wrap'>
                                    {step.log}
                                </pre>
                            </ListView.Collapsible.Content>
                        </ListView.Collapsible.Root>
                    )
                    : (
                        <ListView.Group key={index}>
                            <ListView.Row>
                                <StepCells step={step} openable={false} />
                            </ListView.Row>
                        </ListView.Group>
                    ))}
            </ListView.Root>
        </div>
    )
}

interface StepCellsProps {
    step:     CI.Check.Run.Step
    /** It has output to open: a chevron, turning as it opens. */
    openable: boolean
}

// No header: the first row's widths are the columns'.
function StepCells({ step, openable }: StepCellsProps) {
    const look = CHECK_STEP_STATUSES[step.status]
    const failedExit = step.exitCode !== null && step.exitCode !== 0

    return (
        <>
            <ListView.Cell className='w-6'>
                {openable && (
                    <Icon
                        name='chevron-right'
                        className='text-muted-foreground transition-transform group-data-[state=open]/step:rotate-90'
                    />
                )}
            </ListView.Cell>
            <ListView.Cell className='w-6'>
                <Icon name={look.icon} className={look.className} title={look.label} />
            </ListView.Cell>
            <ListView.Cell>{step.name}</ListView.Cell>
            <ListView.Cell className='w-16 text-destructive'>{failedExit && `exit ${step.exitCode}`}</ListView.Cell>
            <ListView.Cell secondary className='w-20 text-right'>{getStepDuration(step)}</ListView.Cell>
        </>
    )
}

function getRunDuration(run: CI.Check.Run): string {
    if (!run.startedAt)
        return '—'

    if (!run.finishedAt)
        return 'running…'

    return formatDuration(run.finishedAt.getTime() - run.startedAt.getTime())
}

function getStepDuration(step: CI.Check.Run.Step): string {
    if (!step.startedAt || !step.finishedAt)
        return step.status === 'running' ? 'running…' : ''

    return formatDuration(step.finishedAt.getTime() - step.startedAt.getTime())
}

/** `850 ms`, `12 s`, `3 min 4 s`. */
function formatDuration(ms: number): string {
    if (ms < 1_000)
        return `${Math.max(0, Math.round(ms))} ms`

    const seconds = Math.round(ms / 1_000)

    if (seconds < 60)
        return `${seconds} s`

    return `${Math.floor(seconds / 60)} min ${seconds % 60} s`
}
