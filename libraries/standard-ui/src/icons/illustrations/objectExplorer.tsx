import type { SVGProps } from 'react'



export function ObjectExplorerFlatIllustration(props: SVGProps<SVGSVGElement>) {
    return (
        <svg viewBox='0 0 40 40' aria-hidden {...props}>
            <path d='M2 5Q2 3 4 3H36Q38 3 38 5V12H26L20 16L14 12H2Z' className='fill-blue-300 dark:fill-blue-200' />
            <path d='M5 15H13L20 19.5L27 15H35V24H25L20 28L15 24H5Z' className='fill-blue-400' />
            <path d='M9 27H14L20 31.5L26 27H31V34Q31 36 29 36H11Q9 36 9 34Z' className='fill-blue-700 dark:fill-blue-500' />
        </svg>
    )
}
