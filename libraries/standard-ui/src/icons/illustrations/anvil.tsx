import { useId, type CSSProperties } from 'react'
import { cn } from '../../utils/cn'

export interface AnvilIllustrationProps {
    className?: string
    style?:     CSSProperties
}

const ANVIL = 'M0 2.512h30.769V0H100v4.396c0 0-32.967 1.928-32.967 21.978 0 20.049 18.368 21.35 18.368 21.35v5.024H24.176v-5.024c0 0 16.483-1.018 16.483-14.756 0-13.74-17.603-13.187-17.603-13.187C4.396 19.78 0 2.512 0 2.512z'

// "Anvil" by Masrur Mahmood, from the Noun Project (CC BY 3.0), shaded in
// Forge's red (typology-icons/forge). Gradient, clip and filter ids are per
// instance (useId), so several on a page don't share — or lose — each other's.

/** The anvil, shaded — Forge. Centred in a square view box, so it sizes like an Icon. */
export function AnvilIllustration({ className, style }: AnvilIllustrationProps) {
    const id = useId()
    const url = (name: string) => `url(#${name}${id})`

    return (
        <svg viewBox='0 -23.626 100 100' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden className={cn('shrink-0', className)} style={style}>
            <defs>
                <linearGradient id={`body${id}`} x1='0' y1='0' x2='0' y2='1'>
                    <stop offset='0' stopColor='#F05252' />
                    <stop offset='1' stopColor='#9B1C1C' />
                </linearGradient>
                <linearGradient id={`side${id}`} x1='0' y1='0' x2='1' y2='0'>
                    <stop offset='0' stopColor='#FFFFFF' stopOpacity='0.22' />
                    <stop offset='0.45' stopColor='#FFFFFF' stopOpacity='0' />
                    <stop offset='1' stopColor='#000000' stopOpacity='0.28' />
                </linearGradient>
                <linearGradient id={`under${id}`} x1='0' y1='0' x2='0' y2='1'>
                    <stop offset='0' stopColor='#000000' stopOpacity='0.3' />
                    <stop offset='1' stopColor='#000000' stopOpacity='0' />
                </linearGradient>
                <clipPath id={`clip${id}`}>
                    <path d={ANVIL} />
                </clipPath>
                <filter id={`shadow${id}`} x='-30%' y='-30%' width='160%' height='160%'>
                    <feDropShadow dx='0' dy='3' stdDeviation='3' floodColor='#450A0A' floodOpacity='0.35' />
                </filter>
            </defs>
            <path d={ANVIL} fill={url('body')} filter={url('shadow')} />
            <g clipPath={url('clip')}>
                <rect x='0' y='0' width='100' height='53' fill={url('side')} />
                <rect x='0' y='4.4' width='100' height='12' fill={url('under')} />
                <rect x='0' y='0' width='100' height='4.4' fill='#FECACA' fillOpacity='0.75' />
                <rect x='0' y='0' width='100' height='1.2' fill='#FFFFFF' fillOpacity='0.6' />
                <rect x='0' y='47.7' width='100' height='1.4' fill='#FFFFFF' fillOpacity='0.3' />
                <rect x='0' y='50.5' width='100' height='3' fill='#000000' fillOpacity='0.18' />
            </g>
        </svg>
    )
}
