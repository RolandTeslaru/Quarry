import type { CSSProperties } from 'react'
import { cn } from '../../utils/cn'

export interface LineageIllustrationProps {
    className?: string
    style?:     CSSProperties
}



export function LineageFlatIllustration({ className, style }: LineageIllustrationProps) {
    return (
        <svg
            viewBox='0 0 64 64'
            aria-hidden
            fill='none'
            className={cn('shrink-0', className)}
            style={style}
        >
            <g strokeWidth='3.5' strokeLinecap='round'>
                <path d='M18 11C30 11 30 32 46 32M18 53C30 53 30 32 46 32' className='stroke-blue-400/75' />
                <path d='M18 32H45' className='stroke-blue-400' />
            </g>

            <g className='fill-blue-300 dark:fill-blue-200'>
                <rect x='2' y='5' width='21' height='12' rx='3' />
                <rect x='2' y='47' width='21' height='12' rx='3' />
            </g>
            <rect x='2' y='26' width='21' height='12' rx='3' className='fill-blue-400' />
            <rect x='40' y='24' width='22' height='16' rx='3' className='fill-blue-700 dark:fill-blue-500' />
        </svg>
    )
}
