import type { CSSProperties } from 'react'
import { cn } from '../../utils/cn'

export interface LineageIllustrationProps {
    className?: string
    style?:     CSSProperties
}

// Blueprint's `data-lineage` is one path; its three boxes are painted over it.
const LINEAGE = 'M1.053 0C.47 0 0 .471 0 1.053V4.21c0 .58.471 1.052 1.053 1.052h3.275A6.33 6.33 0 0 0 8.056 10a6.33 6.33 0 0 0-3.728 4.737l-3.275-.001A1.053 1.053 0 0 0 0 15.789v3.158C0 19.53.471 20 1.053 20h7.435c.581 0 1.053-.471 1.053-1.053V15.79c0-.58-.472-1.052-1.053-1.052H5.406a5.29 5.29 0 0 1 5.195-4.21v2.105c0 .58.471 1.052 1.052 1.052h7.294c.582 0 1.053-.471 1.053-1.052V7.368c0-.58-.471-1.052-1.053-1.052h-7.294c-.581 0-1.052.471-1.052 1.052v2.106a5.29 5.29 0 0 1-5.194-4.21h3.081c.581 0 1.053-.472 1.053-1.053V1.053A1.053 1.053 0 0 0 8.488 0z'

/** Lineage, flat — Lineage Explorer's app icon: pale inputs, a dark output, grey links; brighter in dark mode. */
export function LineageFlatIllustration({ className, style }: LineageIllustrationProps) {
    return (
        <svg viewBox='-2 -2 24 24' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden className={cn('shrink-0', className)} style={style}>
            <path d={LINEAGE} className='fill-slate-400' />
            <rect x='0' y='0' width='9.541' height='5.262' rx='1.053' className='fill-blue-300 dark:fill-blue-200' />
            <rect x='0' y='14.736' width='9.541' height='5.264' rx='1.053' className='fill-blue-300 dark:fill-blue-200' />
            <rect x='10.601' y='6.316' width='9.399' height='7.369' rx='1.053' className='fill-blue-700 dark:fill-blue-500' />
        </svg>
    )
}
