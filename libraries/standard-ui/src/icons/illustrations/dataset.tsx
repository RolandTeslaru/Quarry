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
 * The sheet — Dataset Viewer's home header and datasets on cards. Its view box is
 * cropped to the sheet (the drawing's 256 square has wide margins), so it fills its box.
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

/** The sheet, flat — Dataset Viewer's app icon and datasets in rows and the tree: sky shades, a strong border. */
export function DatasetFlatIllustration({ className, style }: DatasetIllustrationProps) {
    return (
        <svg viewBox='0 0 24 24' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden className={cn('shrink-0', className)} style={style}>
            <rect x='2.25' y='3.75' width='19.5' height='16.5' rx='1.25' fill='#FFFFFF' stroke='#0369A1' strokeWidth='1.5' />
            <rect x='3' y='7.5' width='3.8' height='12' fill='#BAE6FD' />
            <g stroke='#7DD3FC' strokeWidth='1'>
                <path d='M6.8 7.5 V19.5' />
                <path d='M11.7 7.5 V19.5' />
                <path d='M16.6 7.5 V19.5' />
                <path d='M3 11.7 H21' />
                <path d='M3 15.9 H21' />
            </g>
            <path d='M1.5 5 Q1.5 3 3.5 3 H20.5 Q22.5 3 22.5 5 V7.5 H1.5 Z' fill='#0284C7' />
        </svg>
    )
}
