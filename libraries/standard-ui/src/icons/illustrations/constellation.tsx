import type { SVGProps } from 'react'



export function ConstellationFlatIllustration(props: SVGProps<SVGSVGElement>) {
    return (
        <svg viewBox='-1 -1 50 50' aria-hidden {...props}>
            <path
                d='M7 10L23 24 40 8M23 24L39 37M23 24L10 40'
                fill='none'
                strokeWidth='4'
                className='stroke-blue-400'
            />

            <g className='fill-blue-400'>
                <rect x='1.5' y='4.5' width='11' height='11' rx='3' />
                <rect x='33.5' y='31.5' width='11' height='11' rx='3' />
            </g>
            <g className='fill-blue-700 dark:fill-blue-500'>
                <rect x='34.5' y='2.5' width='11' height='11' rx='3' />
                <rect x='4.5' y='34.5' width='11' height='11' rx='3' />
            </g>
            <rect x='15' y='16' width='16' height='16' rx='4' className='fill-blue-300 dark:fill-blue-200' />
        </svg>
    )
}
