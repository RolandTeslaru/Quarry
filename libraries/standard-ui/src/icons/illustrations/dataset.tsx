import { useId, type CSSProperties } from 'react'
import { cn } from '../../utils/cn'

export interface DatasetIllustrationProps {
    className?: string
    style?:     CSSProperties
}

// Typology's Dataset mark (typology-icons/dataset): a flat sheet with a sky
// header, its first column tinted as the key. The clip id is per instance
// (useId), so several on a page don't share — or lose — each other's.

/**
 * The sheet — Dataset Viewer's mark and datasets everywhere they're shown. Its
 * view box is cropped to the sheet (the drawing's 256 square has wide margins),
 * so it fills its box.
 */
export function DatasetIllustration({ className, style }: DatasetIllustrationProps) {
    const id = useId()

    return (
        <svg viewBox='36 36 184 184' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden className={cn('shrink-0', className)} style={style}>
            <defs>
                <clipPath id={`sheet${id}`}>
                    <rect x='40' y='52' width='176' height='152' rx='12' />
                </clipPath>
            </defs>
            <g clipPath={`url(#sheet${id})`}>
                <rect x='40' y='52' width='176' height='152' fill='#FFFFFF' />
                <rect x='40' y='88' width='44' height='116' fill='#E0F2FE' />
                <g stroke='#CBD5E1' strokeWidth='2'>
                    <path d='M84 88 V204' />
                    <path d='M128 88 V204' />
                    <path d='M172 88 V204' />
                    <path d='M40 117 H216' />
                    <path d='M40 146 H216' />
                    <path d='M40 175 H216' />
                </g>
                <rect x='41.5' y='53.5' width='173' height='149' rx='10.5' stroke='#94A3B8' strokeWidth='3' />
                <rect x='40' y='52' width='176' height='36' fill='#0EA5E9' />
            </g>
        </svg>
    )
}
