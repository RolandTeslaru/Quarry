import { Banner, ObjectCube } from '@/AppKit/Banner'



export function FilterPath() {
    return (
        <Banner grid='isometric' className='text-blue-600 dark:text-blue-400'>
            <Stream start={390} end={490} count={19} spread={50} narrowed={34} />
            <Stream start={490} end={558} count={10} spread={34} narrowed={21} />
            <Stream start={558} end={618} count={5} spread={21} narrowed={12} />
            <path d='M618 59h90M618 83h90' stroke='currentColor' />
            <ObjectCube x={676} y={59} size={18} focused />
            <ObjectCube x={676} y={83} size={18} focused />

            {[490, 558, 618].map((x, index) => {
                const w = 23 - index * 3
                const h = 43 - index * 8

                return (
                    <g key={x} transform={`matrix(.73 .42 0 1 ${x} 71)`} stroke='currentColor'>
                        <rect x={-w - 5} y={-h + 2} width={2 * w} height={2 * h} rx='3' opacity='.6' />
                        <rect x={-w} y={-h} width={2 * w} height={2 * h} rx='3' fill='var(--paper)' strokeWidth='1.3' />
                        <rect x={-w} y={-h} width={2 * w} height={2 * h} rx='3' fill='var(--accent-dots)' opacity='.55' />
                        <rect x={4 - w} y={5 - h} width={2 * w - 8} height={2 * h - 10} rx='1' />
                        <path d='M-8 -6H8L2 1V5L-2 8V1Z' stroke='none' className='fill-blue-700 dark:fill-blue-200' />
                    </g>
                )
            })}
        </Banner>
    )
}



interface StreamProps {
    start:    number
    end:      number
    count:    number
    spread:   number
    narrowed: number
}



function Stream({ start, end, count, spread, narrowed }: StreamProps) {
    return (
        <g>
            {Array.from({ length: count }, (_, index) => {
                const offset   = 2 * index / (count - 1) - 1
                const y        = 71 + offset * spread
                const target   = 71 + offset * narrowed
                const selected = Math.abs(offset) < .19
                const color    = selected ? 'currentColor' : 'var(--ink)'
                const progress = .27 + (index * 7 % 13) / 26
                const center   = start + (end - start) * progress

                return (
                    <g key={index} stroke={color}>
                        <path
                            d={`M${start} ${y} C${start + 32} ${y} ${end - 27} ${target} ${end} ${target}`}
                            opacity={selected ? .9 : .47}
                        />
                        <path
                            transform={`translate(${center} ${y + (target - y) * progress})`}
                            d='M-2.5 0L0 -1.5L2.5 0L0 1.5Z'
                            fill={color}
                            stroke='none'
                        />
                    </g>
                )
            })}
        </g>
    )
}
