import type { SVGProps } from 'react'



export function MediasetFlatIllustration(props: SVGProps<SVGSVGElement>) {
    return (
        <svg viewBox='0 0 64 64' aria-hidden {...props}>
            <rect x='3' y='8' width='58' height='48' rx='5' className='fill-violet-500' />
            <rect x='8' y='13' width='48' height='38' rx='1' className='fill-violet-200' />
            <circle cx='45' cy='23' r='5' className='fill-violet-400' />
            <path d='M8 48L19 28L32 44L42 34L56 48V51H8Z' className='fill-violet-400' />
            <path d='M8 48L19 28L38 51H8Z' className='fill-violet-600' />
        </svg>
    )
}
