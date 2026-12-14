import { Banner, BannerSymbol } from '@/AppKit/Banner'



export function StaffBadges() {
    return (
        <Banner grid='isometric' className='text-teal-700 dark:text-teal-300'>
            <ellipse cx='578' cy='84' rx='86' ry='75' fill='var(--glow)' stroke='none' />

            {[-3, -2, -1, 0, 1, 2].map(position => {
                const selected = position === 0
                const x        = 582 + position * 61
                const y        = selected ? 86 : 62 - position * 11
                const color    = selected ? 'currentColor' : 'var(--ink)'
                const pattern  = selected ? 'var(--accent-dots)' : 'var(--dots)'

                return (
                    <g
                        key={position}
                        transform={`matrix(.97 -.18 0 1 ${x} ${y})`}
                        stroke={color}
                        opacity={selected ? 1 : .55}
                    >
                        <path d='M-3 -145V-43h6V-145' fill={pattern} />
                        <rect x='-6' y='-46' width='12' height='16' rx='2' fill='var(--paper)' />
                        <rect x='-3' y='-43' width='6' height='9' rx='1' />

                        <rect x='-26' y='-35' width='52' height='70' rx='4' fill='var(--paper)' />
                        <rect x='-26' y='-35' width='52' height='70' rx='4' fill={pattern} fillOpacity='.6' />
                        <rect x='-22' y='-29' width='44' height='55' rx='2' fill='var(--paper)' />
                        <rect x='-8' y='-32' width='16' height='3' rx='1.4' fill='var(--paper)' />
                        <rect x='-3' y='-40' width='6' height='10' rx='1' fill='var(--paper)' />

                        <circle cy='-11' r='12' fill={pattern} />
                        <g transform='translate(-8 -19) scale(.8)' fill={color}>
                            <BannerSymbol name={position === 2 ? 'cog' : 'person'} />
                        </g>

                        <path d='M-14 6h28' strokeWidth='2' />
                        <path d='M-10 11h20M-23 31h46' />
                        <path d='M-17 20h35' strokeWidth='6' strokeDasharray='1 .8 1.5 1 .6 1.4 .8 1.2' />
                    </g>
                )
            })}
        </Banner>
    )
}
