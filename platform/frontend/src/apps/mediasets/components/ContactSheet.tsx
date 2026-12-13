import { useId } from 'react'
import { Banner } from '@/AppKit/Banner'

const TILES = [
    ['video', 'image', 'audio', 'document', 'video', 'image'],
    ['document', 'video', 'image', 'audio', 'document', 'video'],
    ['audio', 'document', 'video', 'selection', 'audio', 'document'],
    ['image', 'audio', 'document', 'video', 'image', 'audio'],
    ['video', 'image', 'audio', 'document', 'video', 'image'],
]

const WAVEFORM = [3, 5, 2, 4, 8, 12, 7, 3, 4, 6, 9, 5, 2, 4, 7, 13, 9, 4, 2, 5, 8, 7, 4, 2]



export function ContactSheet() {

    const id = useId()

    return (
        <Banner grid='dots' className='text-violet-600 dark:text-violet-400'>
            <defs>
                <g id={`frame${id}`}>
                    <rect x='-32' y='-22' width='64' height='44' rx='2' fill='var(--paper)' />
                    <rect x='-31' y='-21' width='62' height='42' rx='1' fill='var(--dots)' fillOpacity='.24' />
                </g>
                <g id={`image${id}`}>
                    <rect x='-29' y='-19' width='58' height='38' rx='1' />
                    <circle cx='12' cy='-8' r='4' fill='currentColor' />
                    <path d='M-29 12L-16 -8L-1 6L9 -2L29 14V19H-29Z' />
                    <path d='M-29 15L-11 5L-2 11L13 5L29 16V19H-29Z' fill='currentColor' fillOpacity='.26' />
                </g>
                <g id={`video${id}`}>
                    <circle r='12' fill='var(--paper)' />
                    <path d='M-3 -6L6 0L-3 6Z' fill='currentColor' />
                </g>
                <path
                    id={`document${id}`}
                    d='M-24 -13h23m-23 6h44m-44 5h36m-36 5h41m-41 5h28m-28 5h37'
                    strokeWidth='1.7'
                />
                <g id={`audio${id}`} strokeWidth='1.3'>
                    {WAVEFORM.map((height, index) => (
                        <path key={index} d={`M${index * 2.25 - 26} ${-height}v${height * 2}`} />
                    ))}
                </g>
                <rect
                    id={`selection${id}`}
                    x='-32' y='-22' width='64' height='44' rx='2'
                    fill='var(--accent-dots)'
                    strokeDasharray='2 3'
                />
            </defs>

            <g transform='matrix(.97 -.365 .76 .51 582 88)' className='text-slate-500 dark:text-slate-400'>
                {TILES.map((row, y) => row.map((kind, x) => (
                    <g key={`${x}-${y}`} transform={`translate(${(x - 3) * 72} ${(y - 2) * 50})`} opacity='.66'>
                        <use href={`#frame${id}`} />
                        <use href={`#${kind}${id}`} fill='var(--dots)' />
                    </g>
                )))}
            </g>

            <ellipse cx='582' cy='58' rx='100' ry='66' fill='var(--glow)' stroke='none' />
            <g stroke='currentColor'>
                <path d='M534 88v-33M630 88v-33M596 64v-33M568 111v-33' strokeDasharray='2 3' opacity='.58' />
                <g transform='matrix(.97 -.365 .76 .51 582 54)'>
                    <use href={`#frame${id}`} x='-4' y='5' />
                    <use href={`#frame${id}`} />
                    <use href={`#image${id}`} fill='var(--accent-dots)' />
                    <path d='M-26 -26h-10v10M26 -26h10v10M-26 26h-10v-10M26 26h10v-10' strokeWidth='1.6' />
                </g>
            </g>
        </Banner>
    )
}
