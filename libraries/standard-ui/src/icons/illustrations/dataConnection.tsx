import { useId, type CSSProperties } from 'react'
import { cn } from '../../utils/cn'

export interface DataConnectionIllustrationProps {
    className?: string
    style?:     CSSProperties
}

// Typology's Data Connection mark (typology-icons/data-connection): a stack of
// three copper discs. Gradient and filter ids are per instance (useId),
// so several on a page don't share — or lose — each other's.

/**
 * The stack — Data Connection's home header and sources on cards. Light copper, three tall
 * discs on a narrow footprint. Its view box is cropped to the stack, so it fills its box.
 */
export function DataConnectionIllustration({ className, style }: DataConnectionIllustrationProps) {
    const id = useId()
    const url = (name: string) => `url(#${name}${id})`

    return (
        <svg viewBox='28 36 200 200' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden className={cn('shrink-0', className)} style={style}>
            <defs>
                <linearGradient id={`side${id}`} x1='0' y1='0' x2='1' y2='0'>
                    <stop offset='0' stopColor='#EB9556' />
                    <stop offset='0.12' stopColor='#ED9F65' />
                    <stop offset='0.42' stopColor='#F2BB93' />
                    <stop offset='0.58' stopColor='#EFAB79' />
                    <stop offset='0.88' stopColor='#ED9F65' />
                    <stop offset='1' stopColor='#EB9556' />
                </linearGradient>
                <radialGradient id={`top${id}`} cx='0.45' cy='0.4' r='0.7'>
                    <stop offset='0' stopColor='#F8DAC4' />
                    <stop offset='1' stopColor='#F4C4A0' />
                </radialGradient>
                <filter id={`soft${id}`} x='-30%' y='-80%' width='160%' height='260%'>
                    <feGaussianBlur stdDeviation='7' />
                </filter>
                <filter id={`blur${id}`} x='-20%' y='-60%' width='140%' height='220%'>
                    <feGaussianBlur stdDeviation='3' />
                </filter>
            </defs>
            <ellipse cx='128' cy='226' rx='76' ry='8' fill='#000000' opacity='0.14' filter={url('soft')} />

            <path d='M58 160 V204 A70 19 0 0 0 198 204 V160 Z' fill={url('side')} />
            <path d='M60 202 A68 18 0 0 0 196 202' stroke='#D17734' strokeOpacity='0.25' strokeWidth='3' />
            <ellipse cx='128' cy='160' rx='70' ry='19' fill={url('top')} />
            <ellipse cx='128' cy='162' rx='68' ry='17' fill='#000000' opacity='0.12' filter={url('blur')} />

            <path d='M58 108 V152 A70 19 0 0 0 198 152 V108 Z' fill={url('side')} />
            <path d='M60 150 A68 18 0 0 0 196 150' stroke='#D17734' strokeOpacity='0.25' strokeWidth='3' />
            <path d='M59 110 A69 18.5 0 0 0 197 110' stroke='#FFFFFF' strokeOpacity='0.45' strokeWidth='1.5' />
            <ellipse cx='128' cy='108' rx='70' ry='19' fill={url('top')} />
            <ellipse cx='128' cy='110' rx='68' ry='17' fill='#000000' opacity='0.12' filter={url('blur')} />

            <path d='M58 56 V100 A70 19 0 0 0 198 100 V56 Z' fill={url('side')} />
            <path d='M59 58 A69 18.5 0 0 0 197 58' stroke='#FFFFFF' strokeOpacity='0.45' strokeWidth='1.5' />
            <ellipse cx='128' cy='56' rx='70' ry='19' fill={url('top')} stroke='#FFFFFF' strokeOpacity='0.5' strokeWidth='1.5' />
            <ellipse cx='128' cy='57' rx='62' ry='15' fill='#FFFFFF' opacity='0.12' />
        </svg>
    )
}

/** The stack, simpler — small places: dialog headers, recents. */
export function DataConnectionFrontIllustration({ className, style }: DataConnectionIllustrationProps) {
    const id = useId()
    const url = (name: string) => `url(#${name}${id})`

    return (
        <svg viewBox='0 0 32 32' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden className={cn('shrink-0', className)} style={style}>
            <defs>
                <linearGradient id={`side${id}`} x1='0' y1='0' x2='1' y2='0'>
                    <stop offset='0' stopColor='#D3732D' />
                    <stop offset='0.45' stopColor='#F09A5C' />
                    <stop offset='1' stopColor='#D3732D' />
                </linearGradient>
                <radialGradient id={`top${id}`} cx='0.45' cy='0.4' r='0.7'>
                    <stop offset='0' stopColor='#F7C9A6' />
                    <stop offset='1' stopColor='#F0A774' />
                </radialGradient>
            </defs>
            <ellipse cx='16' cy='29.5' rx='11' ry='1.2' fill='#000000' opacity='0.12' />

            <path d='M4 21.5 V27 A12 3 0 0 0 28 27 V21.5 Z' fill={url('side')} />
            <ellipse cx='16' cy='21.5' rx='12' ry='3' fill={url('top')} />

            <path d='M4 14.5 V20 A12 3 0 0 0 28 20 V14.5 Z' fill={url('side')} />
            <ellipse cx='16' cy='14.5' rx='12' ry='3' fill={url('top')} />

            <path d='M4 7.5 V13 A12 3 0 0 0 28 13 V7.5 Z' fill={url('side')} />
            <ellipse cx='16' cy='7.5' rx='12' ry='3' fill={url('top')} />
        </svg>
    )
}

/** The stack, flat — inline: rows, links, the tree, menus. */
export function DataConnectionFlatIllustration({ className, style }: DataConnectionIllustrationProps) {
    return (
        <svg viewBox='0 0 24 24' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden className={cn('shrink-0', className)} style={style}>
            <path d='M3 17 V21 A9 2.5 0 0 0 21 21 V17 Z' fill='#E8843A' />
            <ellipse cx='12' cy='17' rx='9' ry='2.5' fill='#F6B98A' />

            <path d='M3 11.5 V15.5 A9 2.5 0 0 0 21 15.5 V11.5 Z' fill='#E8843A' />
            <ellipse cx='12' cy='11.5' rx='9' ry='2.5' fill='#F6B98A' />

            <path d='M3 6 V10 A9 2.5 0 0 0 21 10 V6 Z' fill='#E8843A' />
            <ellipse cx='12' cy='6' rx='9' ry='2.5' fill='#F6B98A' />
        </svg>
    )
}
