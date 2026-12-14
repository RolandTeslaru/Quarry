import { Banner } from '@/AppKit/Banner'

const JOBS = [
    [376, 86],
    [444, 54], [444, 118],
    [512, 22], [512, 86], [512, 150],
    [580, 54], [580, 118],
    [648, 22], [648, 86],
    [716, 54], [716, 118],
]

const DEPENDENCIES = [
    [0, 1], [0, 2],
    [1, 3], [1, 4], [2, 4], [2, 5],
    [3, 6], [4, 6], [4, 7], [5, 7],
    [6, 8], [6, 9], [7, 9],
    [8, 10], [9, 10], [9, 11],
]

const ACTIVE_JOB = 6
const NEXT_JOB   = 9



export function BuildOrder() {
    return (
        <Banner grid='isometric' className='text-red-600 dark:text-red-400'>
            {DEPENDENCIES.map(([from, to]) => {

                const [x, y] = JOBS[from]
                const slope  = Math.sign(JOBS[to][1] - y)
                const active = to === ACTIVE_JOB || to === NEXT_JOB || from === NEXT_JOB

                return (
                    <g
                        key={`${from}-${to}`}
                        transform={`translate(${x} ${y + 13}) scale(1 ${slope})`}
                        opacity={active ? .92 : .52}
                        stroke={active ? 'currentColor' : 'var(--ink)'}
                    >
                        <path d='M0 -3l68 32M0 3l68 32' />
                        <path d='M29 9.65L37 17.39L29 17.65' fill='var(--paper)' strokeWidth='1.1' />

                        {active && (
                            <circle r='1.8' stroke='none' fill='currentColor' className='motion-reduce:hidden'>
                                <animateMotion path='M0 0l68 32' dur='2.6s' repeatCount='indefinite' />
                            </circle>
                        )}
                    </g>
                )
            })}

            <ellipse cx='580' cy='53' rx='85' ry='58' fill='var(--glow)' stroke='none' />

            {JOBS.map(([x, y], job) => (
                <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
                    <path d='M-25 11L0 -.75L25 11V16L0 28L-25 16Z' fill='var(--paper)' />
                    <path d='M-25 11L0 23L25 11M0 23v5M-25 11v5L0 28' fill='var(--dots)' />

                    {job === ACTIVE_JOB ? (
                        <g stroke='currentColor'>
                            <path d='M-20 -13V10M20 -13V10M0 -34V-1' strokeDasharray='2 4' opacity='.55' />
                            <Block y={-5} height={9} active />
                            <Block y={-19} height={5} active />
                        </g>
                    ) : (
                        <Block y={0} height={11} />
                    )}
                </g>
            ))}
        </Banner>
    )
}



interface BlockProps {
    y:       number
    height:  number
    active?: boolean
}



function Block({ y, height, active }: BlockProps) {

    const pattern = active ? 'var(--accent-dots)' : 'var(--dots)'

    return (
        <g transform={`translate(0 ${y})`}>
            <path d={`M-20 0L0 -9.4L20 0v${height}l-20 9.4-20-9.4Z`} fill='var(--paper)' />
            {active && <path d={`M20 0L0 9.4v${height}l20 -9.4Z`} fill='currentColor' fillOpacity='.36' />}
            <path d={`M-20 0L0 9.4v${height}l-20 -9.4Z`} fill={pattern} />
            <path d='M-20 0L0 -9.4L20 0L0 9.4Z' fill={pattern} fillOpacity={active ? 1 : .55} />
            <path d='M-7 0L0 -3.3L7 0L0 3.3Z' fill={active ? 'currentColor' : pattern} />
        </g>
    )
}
