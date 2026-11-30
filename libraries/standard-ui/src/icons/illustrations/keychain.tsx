import { useId, type CSSProperties } from 'react'
import { cn } from '../../utils/cn'

export interface KeychainIllustrationProps {
    className?: string
    style?:     CSSProperties
}

// Typology's Keychain mark (typology-icons/keychain): three steel keys fanned
// on one ring. Gradient, clip and filter ids are per instance (useId), so
// several on a page don't share — or lose — each other's.

const KEYS = [
    { fill: 'dark', angle: -26 },
    { fill: 'mid', angle: -4 },
    { fill: 'light', angle: 22 },
]

/**
 * The keys, shaded — app marks (launchpad, sidebar, header, home). Its view box
 * is cropped to the keys (the drawing's 256 square has wide margins; the
 * shadow's tail is cut), so it fills its box.
 */
export function KeychainIllustration({ className, style }: KeychainIllustrationProps) {
    const id = useId()
    const url = (name: string) => `url(#${name}${id})`

    return (
        <svg viewBox='36 28 198 198' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden className={cn('shrink-0', className)} style={style}>
            <defs>
                <linearGradient id={`light${id}`} x1='0' y1='0' x2='1' y2='0'>
                    <stop offset='0' stopColor='#F4F5F7' />
                    <stop offset='1' stopColor='#C8CCD2' />
                </linearGradient>
                <linearGradient id={`mid${id}`} x1='0' y1='0' x2='1' y2='0'>
                    <stop offset='0' stopColor='#D3D6DB' />
                    <stop offset='1' stopColor='#A3A8B0' />
                </linearGradient>
                <linearGradient id={`dark${id}`} x1='0' y1='0' x2='1' y2='0'>
                    <stop offset='0' stopColor='#B0B5BC' />
                    <stop offset='1' stopColor='#80868F' />
                </linearGradient>
                <g id={`key${id}`}>
                    <circle cx='128' cy='96' r='30' />
                    <path d='M120 118 H136 V176 H146 V186 H140 V196 H148 V206 H136 V222 Q128 232 120 222 V150 H114 V142 H120 Z' />
                    <circle cx='128' cy='96' r='21' fill='none' stroke='#FFFFFF' strokeOpacity='0.35' strokeWidth='2' />
                    <circle cx='128' cy='76' r='6' fill='#3A3F46' />
                    <path d='M128 128 V216' fill='none' stroke='#000000' strokeOpacity='0.16' strokeWidth='3' strokeLinecap='round' />
                </g>
                {/* A key's right half, less its hole. */}
                <clipPath id={`half${id}`}>
                    <path d='M196 40 H128 V70 A6 6 0 0 1 128 82 V140 H196 Z' />
                </clipPath>
                <filter id={`shadow${id}`} x='-30%' y='-30%' width='160%' height='160%'>
                    <feDropShadow dx='0' dy='6' stdDeviation='6' floodColor='#1A1D22' floodOpacity='0.3' />
                </filter>
            </defs>
            <g filter={url('shadow')}>
                {KEYS.map(key => (
                    <use key={key.fill} href={`#key${id}`} fill={url(key.fill)} transform={`rotate(${key.angle} 128 56)`} />
                ))}
                <circle cx='128' cy='54' r='22' stroke='#8A9099' strokeWidth='7' />
                <circle cx='128' cy='54' r='22' stroke='#DDE0E4' strokeWidth='4.5' />
                {/* Each key's right half again, over the ring that threads its hole. */}
                {KEYS.map(key => (
                    <g key={key.fill} transform={`rotate(${key.angle} 128 56)`}>
                        <use href={`#key${id}`} fill={url(key.fill)} clipPath={url('half')} />
                    </g>
                ))}
                <path d='M108 48 A22 22 0 0 1 128 32' stroke='#FFFFFF' strokeOpacity='0.8' strokeWidth='1.5' strokeLinecap='round' />
            </g>
        </svg>
    )
}

const SHAFT = 'M120 118 H136 V176 H146 V186 H140 V196 H148 V206 H136 V222 Q128 232 120 222 V150 H114 V142 H120 Z'

// The bow, its ring hole cut through.
const BOW = 'M98 96 a30 30 0 1 0 60 0 a30 30 0 1 0 -60 0 Z M122 76 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0 Z'

// The keys fanned on the ring, back to front, each a step lighter; dark mode lifts them all.
const FLAT_KEYS = [
    {
        angle: -26,
        fill:  'fill-neutral-600 dark:fill-neutral-500',
    },
    {
        angle: -4,
        fill:  'fill-neutral-500 dark:fill-neutral-400',
    },
    {
        angle: 22,
        fill:  'fill-neutral-400 dark:fill-neutral-300',
    },
]

/** The keychain, flat — Keychain's app icon: three keys in greys on the ring, lighter in dark mode. */
export function KeychainFlatIllustration({ className, style }: KeychainIllustrationProps) {
    const id = useId()

    return (
        <svg viewBox='31.2 24 209.6 209.6' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden className={cn('shrink-0', className)} style={style}>
            <defs>
                {/* A key's right half, less its hole. */}
                <clipPath id={`flat${id}`}>
                    <path d='M196 40 H128 V70 A6 6 0 0 1 128 82 V140 H196 Z' />
                </clipPath>
            </defs>
            {FLAT_KEYS.map(key => (
                <g key={key.angle} transform={`rotate(${key.angle} 128 56)`} className={key.fill}>
                    <path d={BOW} fillRule='evenodd' />
                    <path d={SHAFT} />
                </g>
            ))}
            <circle cx='128' cy='54' r='22' strokeWidth='7' className='stroke-neutral-700 dark:stroke-neutral-200' />
            {/* Each key's right half again, over the ring that threads its hole. */}
            {FLAT_KEYS.map(key => (
                <g key={key.angle} transform={`rotate(${key.angle} 128 56)`} className={key.fill} clipPath={`url(#flat${id})`}>
                    <path d={BOW} fillRule='evenodd' />
                    <path d={SHAFT} />
                </g>
            ))}
        </svg>
    )
}
