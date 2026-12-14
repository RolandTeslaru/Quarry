import { Banner } from '@/AppKit/Banner'



export function VersionHistory() {
    return (
        <Banner grid='isometric' className='text-sky-600 dark:text-sky-400'>
            <path d='M478 0V142M583 0V142M688 0V142' strokeDasharray='2 4' opacity='.45' />
            <path d='M451 62V119' />

            {[1, 2, 3, 4].map(version => {
                const latest = version === 4
                const y      = 54 + (4 - version) * 19
                const color  = latest ? 'currentColor' : 'var(--ink)'
                const header = latest ? 'var(--accent-dots)' : 'var(--dots)'

                return (
                    <g key={version} transform={`translate(583 ${y})`} stroke={color}>
                        <path d='M-132 8h29' strokeDasharray='2 4' opacity='.55' />
                        <text x='-143' y='11' fill={color} stroke='none' textAnchor='end' className='font-mono text-[10px]'>
                            v{version}
                        </text>
                        <circle cx='-132' cy='8' r='3' fill='var(--paper)' />
                        {latest && <circle cx='-132' cy='8' r='6.4' />}
                        {latest && <ellipse rx='124' ry='80' fill='var(--glow)' stroke='none' />}

                        <g transform='matrix(1 -.34 .94 .39 0 0)'>
                            <rect x='-66' y='-42' width='132' height='84' rx='2' fill='var(--paper)' strokeWidth='1.4' />
                            <rect x='-66' y='-42' width='132' height='14' fill={header} />
                            <rect x='-66' y='-28' width='22' height='70' fill={color} fillOpacity='.16' />
                            <path d='M-44 -42v84M-22 -42v84M0 -42v84M22 -42v84M44 -42v84
                                     M-66 -28h132M-66 -14h132M-66 0h132M-66 14h132M-66 28h132' />
                            <path d='M-61 -35h11m11 0h7m15 0h11m11 0h7m15 0h11m11 0h7' strokeWidth='2' />

                            {latest && (
                                <path
                                    d='M-44 -28h22v14h-22ZM-22 -14h44V0H-22ZM0 0h22v14H0ZM22 14h44v14H22Z'
                                    fill='var(--accent-dots)'
                                />
                            )}
                        </g>
                    </g>
                )
            })}
        </Banner>
    )
}
