import { Banner } from '@/AppKit/Banner'

const WHEELS = ['T8K*YAX', '96R*CNZ', 'ST8*QYA', 'V96*1CN', 'MST*KQY', '7V9*R1C', '5MS*8KQ']

// The outer rows foreshorten as they wrap around the wheel.
const ROWS = [
    [-62, 11],
    [-47, 17],
    [-26, 23],
    [0, 26],
    [26, 23],
    [47, 17],
    [62, 11],
]



export function CipherWheels() {
    return (
        <Banner grid='dots' className='text-slate-800 dark:text-slate-200'>
            <ellipse cx='582' cy='71' rx='126' ry='56' fill='var(--glow)' stroke='none' />
            <path d='M352 22H770M352 120H770' strokeDasharray='2 4' opacity='.45' />

            {[450, 714].map(x => (
                <g key={x} transform={`translate(${x} 71)`}>
                    <rect x='-11' y='-66' width='22' height='132' rx='3' fill='var(--dots)' />
                    <rect x='-8' y='-62' width='16' height='124' rx='3' fill='var(--paper)' />
                    <circle cy='-54' r='3' fill='var(--dots)' />
                    <circle cy='54' r='3' fill='var(--dots)' />
                </g>
            ))}

            {WHEELS.map((wheel, column) => (
                <g key={wheel} transform={`translate(${480 + column * 34} 71)`}>
                    <rect x='-15' y='-79' width='30' height='158' rx='1' fill='var(--paper)' />
                    <rect x='-15' y='-71' width='30' height='142' fill='var(--dots)' fillOpacity='.29' />

                    {ROWS.map(([y, height], index) => (
                        <g
                            key={y}
                            transform={`translate(0 ${y}) scale(1 ${height / 26})`}
                            opacity={1 - .21 * Math.abs(index - 3)}
                        >
                            <rect x='-14' y='-13' width='28' height='26' rx='1' />

                            {y === 0 ? (
                                <g stroke='currentColor'>
                                    <rect x='-14' y='-13' width='28' height='26' rx='1' fill='var(--accent-dots)' />
                                    <path d='M0 -5.2V5.2M-4.5 -2.6l9 5.2M-4.5 2.6l9 -5.2' strokeWidth='1.5' />
                                </g>
                            ) : (
                                <text y='5' textAnchor='middle' fill='var(--ink)' stroke='none' className='font-mono text-sm'>
                                    {wheel[index]}
                                </text>
                            )}
                        </g>
                    ))}
                </g>
            ))}

            <rect x='460' y='53' width='244' height='36' rx='3' stroke='currentColor' strokeWidth='1.15' />
            <path d='M447 66l8 5-8 5ZM717 66l-8 5 8 5Z' fill='currentColor' stroke='currentColor' />
        </Banner>
    )
}
