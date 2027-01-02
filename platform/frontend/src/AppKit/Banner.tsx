import { useId, type ReactNode } from 'react'
import { useIconPaths, type PathIconName } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'

interface BannerProps {
    className?: string
    grid:       'dots' | 'isometric'
    children?:  ReactNode
}



export function Banner({ className, grid, children }: BannerProps) {

    const id = useId()

    const paint = {
        strokeWidth:     0.8,
        '--dots':        `url(#dots${id})`,
        '--accent-dots': `url(#accent${id})`,
        '--glow':        `url(#glow${id})`,
    }

    return (
        <div
            aria-hidden
            className={cn(
                `pointer-events-none absolute inset-0 -z-10 bg-(--backdrop)
                [--ink:var(--color-slate-500)] dark:[--ink:var(--color-slate-400)]
                [--paper:var(--backdrop)]`,
                className,
            )}
        >
            <svg className='absolute inset-0 size-full' fill='none'>
                <defs>
                    <pattern id={`grid${id}`} width='96' height='96' patternUnits='userSpaceOnUse'>
                        {grid === 'dots' ? (
                            <>
                                <rect width='96' height='96' fill={`url(#points${id})`} />
                                <path d='M4 8h8M8 4v8' stroke='var(--ink)' />
                            </>
                        ) : (
                            <g stroke='var(--ink)'>
                                <path d='M0 0L96 48 0 96M96 0L0 48 96 96' opacity='.55' />
                                <path
                                    d='M0 24L48 0M0 72L96 24M48 96L96 72M0 24L96 72M0 72L48 96M48 0L96 24'
                                    strokeDasharray='2 4'
                                    opacity='.7'
                                />
                                <path d='M43 24h10M48 19v10' />
                            </g>
                        )}
                    </pattern>
                    <pattern id={`points${id}`} width='16' height='16' patternUnits='userSpaceOnUse'>
                        <circle cx='8' cy='8' r='1.25' fill='var(--ink)' />
                    </pattern>
                    <radialGradient id={`shade${id}`} cx='52%' cy='50%' r='50%'>
                        <stop offset='.22' stopColor='var(--paper)' stopOpacity='.93' />
                        <stop offset='1' stopColor='var(--paper)' stopOpacity='0' />
                    </radialGradient>
                </defs>
                <rect width='100%' height='100%' fill={`url(#grid${id})`} opacity='.4' />
                <rect width='100%' height='100%' fill={`url(#shade${id})`} />
            </svg>

            {children && (
                <svg
                    viewBox='365 0 355 142'
                    fill='none'
                    stroke='var(--ink)'
                    strokeLinejoin='round'
                    style={paint}
                    className={`absolute top-1/2 right-0 w-[min(52cqw,54rem)] -translate-y-1/2
                    mask-l-from-68% mask-l-to-90% @max-[42rem]:opacity-15`}
                >
                    <defs>
                        <pattern id={`dots${id}`} width='3' height='3' patternUnits='userSpaceOnUse' stroke='none'>
                            <rect width='3' height='3' fill='var(--ink)' opacity='.055' />
                            <circle cx='1' cy='1' r='.6' fill='var(--ink)' opacity='.6' />
                        </pattern>
                        <pattern id={`accent${id}`} width='2.5' height='2.5' patternUnits='userSpaceOnUse' stroke='none'>
                            <rect width='2.5' height='2.5' fill='currentColor' opacity='.19' />
                            <circle cx='1' cy='1' r='.64' fill='currentColor' />
                        </pattern>
                        <radialGradient id={`glow${id}`}>
                            <stop stopColor='currentColor' stopOpacity='.26' />
                            <stop offset='1' stopColor='currentColor' stopOpacity='0' />
                        </radialGradient>
                    </defs>
                    {children}
                </svg>
            )}
        </div>
    )
}



export function BannerSymbol({ name }: { name: PathIconName }) {
    const { paths } = useIconPaths(name, 'classic')

    return <path d={paths?.join(' ')} fillRule='evenodd' stroke='none' />
}



interface ObjectCubeProps {
    x:        number
    y:        number
    size:     number
    focused?: boolean
}



export function ObjectCube({ x, y, size, focused }: ObjectCubeProps) {
    return (
        <g transform={`translate(${x} ${y}) scale(${size / 20})`}>
            <ellipse rx='23' ry='22' fill='var(--glow)' stroke='none' />
            <path d='M0 -10L10 -5V5L0 10L-10 5V-5Z' fill='var(--paper)' stroke='none' />
            <g stroke='none' opacity={focused ? .9 : .3}>
                <path d='M0 -10L10 -5L0 0L-10 -5Z' className='fill-blue-300 dark:fill-blue-200' />
                <path d='M-10 -5L0 0V10L-10 5Z' className='fill-blue-400' />
                <path d='M10 -5L0 0V10L10 5Z' className='fill-blue-700 dark:fill-blue-500' />
            </g>
            <path d='M-10 -5L0 0V10L-10 5Z' fill='var(--accent-dots)' opacity='.56' />
            <path
                d='M0 -10L10 -5V5L0 10L-10 5V-5ZM-10 -5L0 0L10 -5M0 0V10'
                vectorEffect='non-scaling-stroke'
                className='stroke-blue-600 dark:stroke-blue-200'
                strokeWidth='1.6'
            />
        </g>
    )
}
