import { useId } from 'react'
import { Banner, ObjectCube } from '@/AppKit/Banner'

const FRONT = [544, 64]

const OBJECTS = [
    [616, 30],
    [497, 40],
    [663, 54],
    FRONT,
]



export function ObliqueView() {

    const id = useId()

    return (
        <Banner grid='isometric' className='text-blue-600 dark:text-blue-400'>
            <defs>
                <linearGradient id={id} x2='0' y2='1'>
                    <stop stopColor='currentColor' stopOpacity='.04' />
                    <stop offset='1' stopColor='currentColor' stopOpacity='.16' />
                </linearGradient>
                <marker id={`arrow${id}`} orient='auto' markerWidth='6' markerHeight='6' refX='5' refY='3'>
                    <path d='M0 .5L5 3L0 5.5' fill='none' stroke='currentColor' />
                </marker>
            </defs>

            {OBJECTS.map(([x, y]) => (
                <g key={x} transform={`translate(${x} ${y})`}>
                    <g transform='matrix(1 -.5 1 .5 0 47)' className='stroke-slate-500 dark:stroke-slate-400'>
                        <rect x='-18' y='-12' width='36' height='24' fill='var(--paper)' />
                        <rect x='-18' y='-12' width='36' height='24' fill='var(--dots)' fillOpacity='.4' />
                        <path d='M-18 -12h36v6h-36Z' fillOpacity='.5' className='fill-sky-600 dark:fill-sky-300' />
                        <path d='M-18 0h36M-18 6h36M-9 -6v18M0 -6v18M9 -6v18' strokeWidth='.65' />
                    </g>

                    <path d='M-13 0h26v47h-26Z' fill={`url(#${id})`} stroke='none' />
                    <path d='M-13 6v41M-6 10v37M0 13v34M6 10v37M13 6v41' strokeDasharray='2 3' opacity='.7' />
                    <path d='M-10 24l10 -5 10 5-10 5ZM-10 34l10 -5 10 5-10 5Z' />
                </g>
            ))}

            <g stroke='currentColor' strokeWidth='1.15' markerEnd={`url(#arrow${id})`}>
                <path d='M602 31L512 39' />
                <path d='M652 48L628 36' />
                <path d='M511 41L648 53' />
                <path d='M510 47L531 57' />
                <path d='M649 55L559 63' />
            </g>

            {OBJECTS.map(point => (
                <ObjectCube key={point[0]} x={point[0]} y={point[1]} size={26} focused={point === FRONT} />
            ))}
        </Banner>
    )
}
