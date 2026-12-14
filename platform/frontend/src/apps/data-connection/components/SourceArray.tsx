import { useId } from 'react'
import { Banner } from '@/AppKit/Banner'



export function SourceArray() {

    const disc = useId()

    return (
        <Banner grid='isometric' className='text-amber-700 dark:text-orange-400'>
            <defs>
                <g id={disc}>
                    <path d='M-20 0v9.8a20 6.8 0 0 0 40 0V0Z' fill='var(--paper)' />
                    <path d='M-20 0v9.8a20 6.8 0 0 0 40 0V0Z' />
                    <path d='M-19 6.8a19 6.8 0 0 0 38 0' fill='none' opacity='.7' />
                    <ellipse rx='20' ry='6.8' fill='var(--paper)' />
                    <ellipse rx='20' ry='6.8' fillOpacity='.55' />
                    <ellipse rx='16' ry='5.5' fill='none' opacity='.63' />
                    <circle cx='-13' cy='9' r='1' />
                </g>
            </defs>

            <g stroke='currentColor'>
                <path d='M398 8L760 176M398 176L760 8' />
                <path
                    d='M579 92L760 176M579 92L398 8M579 92L760 8M579 92L398 176'
                    className='motion-reduce:hidden'
                    strokeDasharray='6 37'
                    strokeLinecap='round'
                    strokeWidth='3'
                >
                    <animate attributeName='stroke-dashoffset' from='0' to='-43' dur='3.2s' repeatCount='indefinite' />
                </path>
            </g>
            <ellipse cx='579' cy='67' rx='67' ry='70' fill='var(--glow)' stroke='none' />

            {[-2, -1, 0, 1, 2].map(column => {
                const x    = 579 + column * 86
                const rows = column % 2 === 0 ? [12, 92, 172] : [52, 132]

                return rows.map(y => {
                    const selected = column === 0 && y === 92
                    const pattern  = selected ? 'var(--accent-dots)' : 'var(--dots)'
                    const stack    = selected ? 'translate(0 -31) scale(1.25)' : 'translate(0 -24)'

                    return (
                        <g
                            key={`${x}-${y}`}
                            transform={`translate(${x} ${y})`}
                            stroke={selected ? 'currentColor' : 'var(--ink)'}
                        >
                            <path d='M-39 0L0 -18L39 0V5L0 23L-39 5Z' fill='var(--paper)' />
                            <path d='M-39 0L0 -18L39 0L0 18Z M-39 0V5L0 23V18' fill={pattern} />

                            <g transform={stack} fill={pattern}>
                                <use href={`#${disc}`} y='12.8' />
                                <use href={`#${disc}`} />
                                <use href={`#${disc}`} y='-12.8' />
                            </g>
                        </g>
                    )
                })
            })}
        </Banner>
    )
}
