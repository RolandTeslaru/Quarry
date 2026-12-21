import type { SVGProps } from 'react'
import { Icon } from '../Icon'



export function ObjectExplorerFlatIllustration(props: SVGProps<SVGSVGElement>) {
    return (
        <svg viewBox='0 0 43 41' aria-hidden {...props}>
            <path d='M2 5Q2 3 4 3H36Q38 3 38 5V11H26L20 17L14 11H2Z' className='fill-blue-300 dark:fill-blue-200' />
            <path d='M2 14H13L20 21L27 14H38V23H26L20 29L14 23H2Z' className='fill-blue-400' />
            <path
                d='M2 26H13L20 33L27 26H38V34Q38 36 36 36H4Q2 36 2 34Z'
                className='fill-blue-700 dark:fill-blue-500'
            />

            <circle cx='31' cy='27' r='7' className='fill-white dark:fill-blue-950' />
            <Icon
                name='search'
                x={23}
                y={19}
                size={18}
                overflow='visible'
                paintOrder='stroke'
                strokeWidth={3}
                className='stroke-white text-blue-950 dark:stroke-blue-950 dark:text-blue-50'
            />
        </svg>
    )
}
