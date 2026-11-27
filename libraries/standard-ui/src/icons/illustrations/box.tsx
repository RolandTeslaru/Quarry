import { useId, type CSSProperties } from 'react'
import { cn } from '../../utils/cn'

export interface BoxIllustrationProps {
    className?: string
    style?:     CSSProperties
}

// Typology's Projects marks (typology-icons/projects): a kraft cardboard box,
// taped shut, with a hand slot — Blueprint's `box` made solid. Gradient, clip
// and filter ids are per instance (useId), so several on a page don't share —
// or lose — each other's.

const SHAPE = 'M70 54 H186 Q190 54 192.2 57.4 L217.8 96.6 Q220 100 220 104 V212 Q220 218 214 218 H42 Q36 218 36 212 V104 Q36 100 38.2 96.6 L63.8 57.4 Q66 54 70 54 Z'

/**
 * The box, shaded — large places (cards). Its view box is cropped to the box
 * (the drawing's 256 square has wide margins), so it fills its box.
 */
export function BoxIllustration({ className, style }: BoxIllustrationProps) {
    const id = useId()
    const url = (name: string) => `url(#${name}${id})`

    return (
        <svg viewBox='28 33 200 200' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden className={cn('shrink-0', className)} style={style}>
            <defs>
                <linearGradient id={`top${id}`} x1='0' y1='0' x2='0' y2='1'>
                    <stop offset='0' stopColor='#E9C48F' />
                    <stop offset='1' stopColor='#D9AC6E' />
                </linearGradient>
                <linearGradient id={`front${id}`} x1='0' y1='0' x2='0' y2='1'>
                    <stop offset='0' stopColor='#C99355' />
                    <stop offset='1' stopColor='#A9743A' />
                </linearGradient>
                <linearGradient id={`side${id}`} x1='0' y1='0' x2='1' y2='0'>
                    <stop offset='0' stopColor='#FFFFFF' stopOpacity='0.1' />
                    <stop offset='0.5' stopColor='#FFFFFF' stopOpacity='0' />
                    <stop offset='1' stopColor='#000000' stopOpacity='0.12' />
                </linearGradient>
                <linearGradient id={`tape${id}`} x1='0' y1='0' x2='0' y2='1'>
                    <stop offset='0' stopColor='#F3DDB2' />
                    <stop offset='1' stopColor='#E8C893' />
                </linearGradient>
                <linearGradient id={`lip${id}`} x1='0' y1='0' x2='0' y2='1'>
                    <stop offset='0' stopColor='#000000' stopOpacity='0.22' />
                    <stop offset='1' stopColor='#000000' stopOpacity='0' />
                </linearGradient>
                <clipPath id={`clip${id}`}>
                    <path d={SHAPE} />
                </clipPath>
                <filter id={`shadow${id}`} x='-30%' y='-30%' width='160%' height='160%'>
                    <feDropShadow dx='0' dy='6' stdDeviation='7' floodColor='#3B2410' floodOpacity='0.28' />
                </filter>
            </defs>
            <g filter={url('shadow')}>
                <path d={SHAPE} fill={url('front')} />
                <g clipPath={url('clip')}>
                    <rect x='30' y='48' width='196' height='52' fill={url('top')} />
                    <rect x='30' y='100' width='196' height='124' fill={url('side')} />
                    <rect x='30' y='100' width='196' height='12' fill={url('lip')} />
                    <path d='M122 48 H134 L140 100 H116 Z' fill={url('tape')} />
                    <rect x='116' y='100' width='24' height='26' fill={url('tape')} />
                    <path d='M116 126 H140' stroke='#B8894D' strokeOpacity='0.5' strokeWidth='1.5' />
                    <path d='M30 100 H226' stroke='#F6DCB4' strokeOpacity='0.7' strokeWidth='2' />
                </g>
                <rect x='96' y='148' width='64' height='18' rx='9' fill='#5A3818' />
                <path d='M104 149.5 H152' stroke='#000000' strokeOpacity='0.35' strokeWidth='3' strokeLinecap='round' />
                <path d='M100 167.5 H156' stroke='#E2B77D' strokeOpacity='0.6' strokeWidth='1.5' strokeLinecap='round' />
            </g>
        </svg>
    )
}

/** The box, simpler — small places: dialog headers, recents. */
export function BoxFrontIllustration({ className, style }: BoxIllustrationProps) {
    const id = useId()
    const url = (name: string) => `url(#${name}${id})`

    return (
        <svg viewBox='0 0 32 32' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden className={cn('shrink-0', className)} style={style}>
            <defs>
                <linearGradient id={`top${id}`} x1='0' y1='0' x2='0' y2='1'>
                    <stop offset='0' stopColor='#E9C48F' />
                    <stop offset='1' stopColor='#D9AC6E' />
                </linearGradient>
                <linearGradient id={`front${id}`} x1='0' y1='0' x2='0' y2='1'>
                    <stop offset='0' stopColor='#C99355' />
                    <stop offset='1' stopColor='#A9743A' />
                </linearGradient>
                <filter id={`shadow${id}`} x='-20%' y='-20%' width='140%' height='150%'>
                    <feDropShadow dx='0' dy='0.75' stdDeviation='0.8' floodColor='#3B2410' floodOpacity='0.25' />
                </filter>
            </defs>
            <g filter={url('shadow')}>
                <path d='M9.5 6 H22.5 Q23.3 6 23.8 6.7 L28 12.5 H4 L8.2 6.7 Q8.7 6 9.5 6 Z' fill={url('top')} />
                <path d='M4 12.5 H28 V25.5 Q28 27 26.5 27 H5.5 Q4 27 4 25.5 Z' fill={url('front')} />
                <path d='M15.2 6 H16.8 L17.5 12.5 H14.5 Z' fill='#F3DDB2' />
                <rect x='14.5' y='12.5' width='3' height='3.5' fill='#F3DDB2' />
                <path d='M4.5 12.5 H27.5' stroke='#F6DCB4' strokeOpacity='0.7' strokeWidth='0.5' />
                <rect x='12' y='18.5' width='8' height='2.5' rx='1.25' fill='#5A3818' />
            </g>
        </svg>
    )
}

/** The box, flat — inline: rows, links, the tree, menus. */
export function BoxFlatIllustration({ className, style }: BoxIllustrationProps) {
    return (
        <svg viewBox='0 0 24 24' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden className={cn('shrink-0', className)} style={style}>
            <path d='M7 4 H17 Q17.8 4 18.2 4.6 L21.5 9.5 H2.5 L5.8 4.6 Q6.2 4 7 4 Z' fill='#E0B373' />
            <path d='M2.5 9.5 H21.5 V18.5 Q21.5 20 20 20 H4 Q2.5 20 2.5 18.5 Z' fill='#C99355' />
            <path d='M11.2 4 H12.8 L13.2 9.5 H10.8 Z' fill='#F3DDB2' />
            <rect x='10.8' y='9.5' width='2.4' height='3' fill='#F3DDB2' />
            <rect x='8.5' y='13.5' width='7' height='2' rx='1' fill='#6B4320' />
        </svg>
    )
}
