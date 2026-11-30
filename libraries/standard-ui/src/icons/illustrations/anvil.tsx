import { useId, type CSSProperties } from 'react'
import { cn } from '../../utils/cn'

export interface AnvilIllustrationProps {
    className?: string
    style?:     CSSProperties
}

const ANVIL = 'M0 2.512h30.769V0H100v4.396c0 0-32.967 1.928-32.967 21.978 0 20.049 18.368 21.35 18.368 21.35v5.024H24.176v-5.024c0 0 16.483-1.018 16.483-14.756 0-13.74-17.603-13.187-17.603-13.187C4.396 19.78 0 2.512 0 2.512z'

// The lit side of the gloss: everything above a curve from the face down to the horn.
const LIT = 'M-1 -1 H73 Q26 26 -1 73 Z'

// "Anvil" by Masrur Mahmood, from the Noun Project (CC BY 3.0), in flat reds with
// a gloss from the side (typology-icons/forge). Clip ids are per instance (useId),
// so several on a page don't share — or lose — each other's.

/** The anvil, glossy — Forge's home header. Centred in a square view box, so it sizes like an Icon. */
export function AnvilIllustration({ className, style }: AnvilIllustrationProps) {
    const id = useId()
    const url = (name: string) => `url(#${name}${id})`

    return (
        <svg viewBox='0 -23.626 100 100' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden className={cn('shrink-0', className)} style={style}>
            <defs>
                <clipPath id={`anvil${id}`}>
                    <path d={ANVIL} />
                </clipPath>
                <clipPath id={`lit${id}`}>
                    <path d={LIT} />
                </clipPath>
            </defs>
            <path d={ANVIL} fill='#B91C1C' />
            <g clipPath={url('anvil')}>
                <path d={LIT} fill='#EF4444' />
                <rect x='-1' y='-1' width='102' height='5.4' fill='#F87171' />
                <rect x='-1' y='-1' width='102' height='5.4' fill='#FCA5A5' clipPath={url('lit')} />
                <rect x='-1' y='47.7' width='102' height='6' fill='#991B1B' />
            </g>
        </svg>
    )
}

/** The anvil, flat — Forge's app icon: three reds in bands (face, body, foot), no gloss. */
export function AnvilFlatIllustration({ className, style }: AnvilIllustrationProps) {
    const id = useId()

    return (
        <svg viewBox='0 -23.626 100 100' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden className={cn('shrink-0', className)} style={style}>
            <defs>
                <clipPath id={`flat${id}`}>
                    <path d={ANVIL} />
                </clipPath>
            </defs>
            <path d={ANVIL} fill='#DC2626' />
            <g clipPath={`url(#flat${id})`}>
                <rect x='-1' y='-1' width='102' height='6.4' fill='#F87171' />
                <rect x='-1' y='46.5' width='102' height='8' fill='#991B1B' />
            </g>
        </svg>
    )
}
