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
 * The stack — large places (cards) and app marks (launchpad, sidebar, header). Its view box is cropped
 * to the stack (the drawing's 256 square has wide margins), so it fills its box.
 */
export function DataConnectionIllustration({ className, style }: DataConnectionIllustrationProps) {
    const id = useId()
    const url = (name: string) => `url(#${name}${id})`

    return (
        <svg viewBox='33 35 190 190' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden className={cn('shrink-0', className)} style={style}>
            <defs>
                <linearGradient id={`side${id}`} x1='0' y1='0' x2='1' y2='0'>
                    <stop offset='0' stopColor='#C87232' />
                    <stop offset='0.12' stopColor='#E18038' />
                    <stop offset='0.42' stopColor='#ED9D61' />
                    <stop offset='0.58' stopColor='#EA8E4A' />
                    <stop offset='0.88' stopColor='#E18038' />
                    <stop offset='1' stopColor='#C87232' />
                </linearGradient>
                <radialGradient id={`top${id}`} cx='0.45' cy='0.4' r='0.7'>
                    <stop offset='0' stopColor='#F2BB93' />
                    <stop offset='1' stopColor='#EEA671' />
                </radialGradient>
                <filter id={`soft${id}`} x='-30%' y='-80%' width='160%' height='260%'>
                    <feGaussianBlur stdDeviation='7' />
                </filter>
                <filter id={`blur${id}`} x='-20%' y='-60%' width='140%' height='220%'>
                    <feGaussianBlur stdDeviation='3' />
                </filter>
            </defs>
            <ellipse cx='128' cy='224' rx='88' ry='9' fill='#000000' opacity='0.14' filter={url('soft')} />

            <path d='M46 158 V202 A82 22 0 0 0 210 202 V158 Z' fill={url('side')} />
            <path d='M48 200 A80 21 0 0 0 208 200' stroke='#A25C29' strokeOpacity='0.25' strokeWidth='3' />
            <ellipse cx='128' cy='158' rx='82' ry='22' fill={url('top')} />
            <ellipse cx='128' cy='160' rx='80' ry='20' fill='#000000' opacity='0.12' filter={url('blur')} />

            <path d='M46 108 V152 A82 22 0 0 0 210 152 V108 Z' fill={url('side')} />
            <path d='M48 150 A80 21 0 0 0 208 150' stroke='#A25C29' strokeOpacity='0.25' strokeWidth='3' />
            <path d='M47 110 A81 21.5 0 0 0 209 110' stroke='#FFFFFF' strokeOpacity='0.45' strokeWidth='1.5' />
            <ellipse cx='128' cy='108' rx='82' ry='22' fill={url('top')} />
            <ellipse cx='128' cy='110' rx='80' ry='20' fill='#000000' opacity='0.12' filter={url('blur')} />

            <path d='M46 58 V102 A82 22 0 0 0 210 102 V58 Z' fill={url('side')} />
            <path d='M47 60 A81 21.5 0 0 0 209 60' stroke='#FFFFFF' strokeOpacity='0.45' strokeWidth='1.5' />
            <ellipse cx='128' cy='58' rx='82' ry='22' fill={url('top')} stroke='#FFFFFF' strokeOpacity='0.5' strokeWidth='1.5' />
            <ellipse cx='128' cy='59' rx='74' ry='18' fill='#FFFFFF' opacity='0.12' />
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
