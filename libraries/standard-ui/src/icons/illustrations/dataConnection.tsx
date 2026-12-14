import type { CSSProperties } from 'react'
import { cn } from '../../utils/cn'

export interface DataConnectionIllustrationProps {
    className?: string
    style?:     CSSProperties
}



export function DataConnectionFlatIllustration({ className, style }: DataConnectionIllustrationProps) {
    return (
        <svg
            viewBox='0 0 64 64'
            aria-hidden
            className={cn('shrink-0', className)}
            style={style}
        >
            <path
                d='M6 10v12.6a26 8 0 0 0 52 0V10Z'
                fill='color-mix(in srgb, var(--color-orange-400) 62%, var(--color-orange-200))'
            />
            <path
                d='M6 25.5v11.6a26 8 0 0 0 52 0V25.5a26 8 0 0 1 -52 0Z'
                fill='color-mix(in srgb, var(--color-orange-500) 60%, var(--color-orange-300))'
            />
            <path
                d='M6 40v11.6a26 8 0 0 0 52 0V40a26 8 0 0 1 -52 0Z'
                fill='color-mix(in srgb, var(--color-orange-700) 48%, var(--color-orange-400))'
            />

            <path
                d='M35 10H58V22.6a26 8 0 0 1 -23 7.95Z
                   M35 33.45a26 8 0 0 0 23 -7.95v11.6a26 8 0 0 1 -23 7.95Z
                   M35 47.95a26 8 0 0 0 23 -7.95v11.6a26 8 0 0 1 -23 7.95Z'
                className='fill-amber-900/25'
            />
            <ellipse cx='32' cy='10' rx='26' ry='8' className='fill-orange-200' />
        </svg>
    )
}
