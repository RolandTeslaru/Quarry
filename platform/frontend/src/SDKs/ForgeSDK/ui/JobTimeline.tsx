import { cn } from '@quarry/standard-ui/utils/cn'
import { Forge } from '@quarry/shared/domain'
import { useNow } from '@/hooks/useNow'
import { duration } from '@/utils/format'

// What a job goes through, as its timestamps tell it. Running is one phase until the agent reports finer ones.
const PHASES = [
    { label: 'Waiting for inputs', color: 'bg-slate-400' },
    { label: 'Queued',             color: 'bg-amber-500' },
    { label: 'Running',            color: 'bg-sky-500' },
] as const

// A tick every this many ms: the first that leaves at most MAX_TICKS on the axis.
const TICK_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1_800, 3_600, 7_200].map(seconds => seconds * 1_000)
const MAX_TICKS = 6

// The shortest axis: a job that took no time still has one.
const MIN_SPAN_MS = 1_000

const timeFormatter = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' })
const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'long' })

interface Segment {
    label: string
    color: string
    from:  number
    to:    number
}

interface Props {
    job:   Forge.Job
    /** When it began waiting: its build's start. */
    start: Date
}

/**
 * A job's phases on a time axis, from its build's start. Until it finishes it ends at now, every second: the last
 * phase grows and the axis stretches with it.
 */
export function JobTimeline({ job, start }: Props) {
    const finished = !Forge.Job.UNFINISHED.includes(job.status)
    const now = useNow(!finished)

    const from = start.getTime()
    const to = job.finishedAt?.getTime() ?? now
    const segments = getSegments(job, from, to)

    const span = Math.max(to - from, MIN_SPAN_MS)
    const ticks = getTicks(from, from + span)

    // A length of time as a share of the axis.
    const getPercent = (ms: number) => `${(ms / span) * 100}%`

    return (
        <div className='flex flex-col gap-4'>
            <ul className='flex flex-wrap gap-x-4 gap-y-1'>
                {segments.map(segment => (
                    <li key={segment.label} className='flex items-center gap-1.5 type-secondary'>
                        <span className={cn('size-2.5 rounded-full', segment.color)} />
                        <span className='text-foreground'>{segment.label}</span>
                        {duration(segment.to - segment.from)}
                    </li>
                ))}
            </ul>

            {/* Side padding: the first and last tick's labels are centred on them. */}
            <div className='flex flex-col px-8'>
                <div className='relative h-5 overflow-hidden rounded-sm bg-muted' role='img' aria-label={getSummary(segments)}>
                    {segments.map(segment => (
                        <div
                            key={segment.label}
                            title={`${segment.label}: ${duration(segment.to - segment.from)}`}
                            className={cn('absolute inset-y-0 min-w-0.5', segment.color)}
                            style={{ left: getPercent(segment.from - from), width: getPercent(segment.to - segment.from) }}
                        />
                    ))}
                </div>

                <div className='relative h-6 border-t'>
                    {ticks.map(tick => (
                        <span
                            key={tick}
                            className='absolute top-0 flex -translate-x-1/2 flex-col items-center type-secondary'
                            style={{ left: getPercent(tick - from) }}
                        >
                            <span className='h-1.5 w-px bg-border' />
                            <span className='whitespace-nowrap'>{timeFormatter.format(tick)}</span>
                        </span>
                    ))}
                </div>
            </div>

            <span className='self-center type-secondary'>{dateFormatter.format(start)}</span>
        </div>
    )
}

// Each phase it has begun, up to the next one's start, or `to` for the one it's in.
function getSegments(job: Forge.Job, from: number, to: number): Segment[] {
    const starts = [from, job.scheduledAt?.getTime(), job.startedAt?.getTime()]
    const segments: Segment[] = []

    for (let index = 0; index < PHASES.length; index++) {
        const begun = starts[index]

        if (begun === undefined)
            break

        segments.push({
            ...PHASES[index],
            from: begun,
            to:   starts[index + 1] ?? to,
        })
    }

    return segments
}

// Round times on the wall clock, a step apart.
function getTicks(from: number, to: number): number[] {
    const step = TICK_STEPS.find(candidate => (to - from) / candidate <= MAX_TICKS) ?? TICK_STEPS[TICK_STEPS.length - 1]
    const ticks: number[] = []

    for (let tick = Math.ceil(from / step) * step; tick <= to; tick += step)
        ticks.push(tick)

    return ticks
}

function getSummary(segments: Segment[]): string {
    const parts = segments.map(segment => `${segment.label} ${duration(segment.to - segment.from)}`)

    return `Job timeline: ${parts.join(', ')}`
}
