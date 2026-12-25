import type { ComponentProps } from 'react'
import { cn } from '../utils/cn'

const EDGES = {
    rounded: {
        start: 0,
        path:  'C5 0 7 2 9 4L12.6 7.6Q14 9 15.4 7.6L19 4C21 2 23 0 28 0',
    },
    sharp: {
        start: 6,
        path:  'L14 8L22 0',
    },
}

export type FloatingPointerProps = Omit<ComponentProps<'svg'>, 'children'> & {
    shape?: keyof typeof EDGES
}



export function FloatingPointer({ shape = 'rounded', className, ...props }: FloatingPointerProps) {

    const { start, path } = EDGES[shape]
    const edge = `M${start} 0${path}`

    return (
        <svg
            {...props}
            className={cn('floating-pointer', className)}
            data-slot='floating-pointer'
            viewBox='0 0 28 10'
            preserveAspectRatio='none'
            aria-hidden='true'
            focusable='false'
        >
            <path className='floating-pointer-fill' d={`${edge}V-1H${start}Z`} />
            <path
                className={cn('floating-pointer-border', shape === 'sharp' && '[stroke-linejoin:miter]!')}
                d={edge}
                vectorEffect='non-scaling-stroke'
            />
        </svg>
    )
}
