import { useId } from 'react'
import { Banner } from '@/AppKit/Banner'

const COLUMNS = [
    [-106, -56, 0, 56, 112],
    [-92, -42, 8, 58, 108],
    [-72, 0, 72],
    [-108, -50, 8, 66, 117],
    [-80, -25, 30, 85, 140],
]

const LINKS = [
    [[0, 0], [1, 1], [2, 1], [2, 2], [3, 3], [4, 3]],
    [[0, 0], [1, 1], [2, 1], [3, 1], [3, 2], [4, 2]],
    [[0, 0], [0, 1], [1, 1], [1, 2], [1, 3], [2, 4]],
    [[0, 0], [1, 0], [1, 1], [2, 2], [3, 2], [3, 3], [4, 4]],
]

const TRACE = new Set(['0-2', '1-2', '2-1', '3-2', '3-3', '4-3'])



export function LiftedPath() {

    const slab = useId()

    return (
        <Banner grid='isometric' className='text-blue-600 dark:text-blue-400'>
            <defs>
                <g id={slab}>
                    <rect x='-18' y='-9' width='36' height='18' rx='2' fill='var(--paper)' />
                    <rect x='-18' y='-9' width='36' height='18' rx='2' />
                    <path d='M-14 0h9' strokeWidth='1.6' />
                </g>
            </defs>

            <g transform='matrix(.86 -.31 .68 .44 583 76)'>
                {LINKS.map((links, column) => links.map(([from, to]) => {

                    const x      = (column - 2) * 106
                    const start  = COLUMNS[column][from]
                    const end    = COLUMNS[column + 1][to]
                    const active = TRACE.has(`${column}-${from}`) && TRACE.has(`${column + 1}-${to}`)

                    return (
                        <path
                            key={`${column}-${from}-${to}`}
                            d={`M${x + 16} ${start}C${x + 63} ${start} ${x + 43} ${end} ${x + 90} ${end}`}
                            stroke={active ? 'currentColor' : 'var(--ink)'}
                            strokeWidth={active ? 3.5 : 1.4}
                        />
                    )
                }))}
            </g>

            {COLUMNS.map((rows, column) => rows.map((y, row) => {

                const key = `${column}-${row}`
                const x   = (column - 2) * 106
                const u   = 583 + .86 * x + .68 * y
                const v   = 76 - .31 * x + .44 * y

                return (
                    <g key={key} transform={`translate(${u} ${v})`}>
                        <use href={`#${slab}`} transform='matrix(.86 -.31 .68 .44 0 0)' fill='var(--dots)' />
                        <use
                            href={`#${slab}`}
                            transform='matrix(.86 -.31 .68 .44 0 -5)'
                            fill='var(--dots)'
                            stroke={TRACE.has(key) ? 'currentColor' : 'var(--ink)'}
                        />
                    </g>
                )
            }))}

            <g transform='translate(583 76)' stroke='currentColor'>
                <ellipse cy='-12' rx='56' ry='43' fill='var(--glow)' stroke='none' />
                <path d='M-29 2v-22M29 -2v-22M12 -13v-22M-12 13v-22' strokeDasharray='2 4' opacity='.55' />
                <g transform='matrix(.86 -.31 .68 .44 0 -22)'>
                    <rect x='-24' y='-13.5' width='48' height='27' rx='2' fill='var(--paper)' />
                    <rect x='-24' y='-13.5' width='48' height='27' rx='2' fill='var(--accent-dots)' />
                    <rect x='-24' y='-13.5' width='48' height='27' rx='2' fill='currentColor' fillOpacity='.53' />
                    <path d='M-6 -3h12v6h-12ZM-6 -1H6M-2 -1V3' className='stroke-blue-100' />
                </g>
            </g>
        </Banner>
    )
}
