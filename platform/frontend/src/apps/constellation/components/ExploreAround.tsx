import type { PathIconName } from '@quarry/standard-ui/icons'
import { Banner, BannerSymbol } from '@/AppKit/Banner'

const BUILDING = 'var(--color-amber-400)'
const EVENT    = 'var(--color-violet-400)'
const VEHICLE  = 'var(--color-emerald-400)'
const PLACE    = 'var(--color-blue-400)'



export function ExploreAround() {
    return (
        <Banner grid='dots' className='text-cyan-600 dark:text-cyan-400'>
            <path
                d='M578 73L567 28M578 73L626 34M578 73L642 101L687 113M578 73L564 113
                   M578 73L507 100L451 108M578 73L477 69L418 69M444 30L513 37M708 36L666 65L704 86'
                opacity='.8'
            />
            <path d='M513 37L578 73L666 65' stroke='currentColor' strokeWidth='1.8' />
            <circle cx='578' cy='73' r='28' stroke='currentColor' strokeDasharray='1 3' opacity='.67' />
            <circle cx='578' cy='73' r='43' fill='var(--glow)' stroke='none' />

            <g transform='translate(578 73)' stroke='currentColor'>
                <rect x='-19' y='-19' width='38' height='38' rx='5' />
                <rect x='-16' y='-16' width='32' height='32' rx='3' fill='var(--paper)' />
                <rect x='-16' y='-16' width='32' height='32' rx='3' fill='var(--accent-dots)' opacity='.7' />
                <g transform='translate(-10 -10)' className='fill-cyan-800 dark:fill-cyan-100'>
                    <BannerSymbol name='person' />
                </g>
            </g>

            <Neighbour x={513} y={37} name='office' tint={BUILDING} />
            <Neighbour x={567} y={28} name='calendar' tint={EVENT} />
            <Neighbour x={626} y={34} name='truck' tint={VEHICLE} />
            <Neighbour x={666} y={65} name='map-marker' tint={PLACE} />
            <Neighbour x={642} y={101} name='document' tint={EVENT} />
            <Neighbour x={564} y={113} name='mobile-phone' />
            <Neighbour x={507} y={100} name='person' />
            <Neighbour x={477} y={69} name='shop' tint={BUILDING} />

            <Neighbour x={444} y={30} name='person' scale={.8} />
            <Neighbour x={451} y={108} name='person' scale={.8} />
            <Neighbour x={708} y={36} name='office' tint={BUILDING} scale={.9} />
            <Neighbour x={704} y={86} name='truck' tint={VEHICLE} scale={.9} />
            <Neighbour x={687} y={113} name='calendar' tint={EVENT} scale={.8} />
            <Neighbour x={418} y={69} name='map-marker' tint={PLACE} scale={.8} />
        </Banner>
    )
}



interface NeighbourProps {
    x:      number
    y:      number
    name:   PathIconName
    tint?:  string
    scale?: number
}



function Neighbour({ x, y, name, tint = 'var(--ink)', scale = 1 }: NeighbourProps) {
    return (
        <g transform={`translate(${x} ${y}) scale(${scale})`}>
            <rect x='-10' y='-10' width='20' height='20' rx='2' className='fill-slate-50 dark:fill-slate-900' />
            <g transform='scale(.62) translate(-10 -10)' fill={`color-mix(in srgb, ${tint} 30%, var(--ink))`}>
                <BannerSymbol name={name} />
            </g>
        </g>
    )
}
