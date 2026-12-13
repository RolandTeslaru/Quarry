import { useId } from 'react'
import { Banner } from '@/AppKit/Banner'



export function CodeReview() {

    const commit = useId()

    return (
        <Banner grid='dots' className='text-violet-600 dark:text-violet-400'>
            <defs>
                <g id={commit}>
                    <circle r='4' fill='var(--paper)' strokeWidth='1.35' />
                    <circle r='1.56' fill='currentColor' stroke='none' />
                </g>
            </defs>

            <g className='text-slate-500 dark:text-slate-400'>
                <path d='M351 22H765M392 22C435 22 427 119 483 119H648C702 119 654 62 709 62H742
                         M502 119C545 119 503 154 568 154H736M585 22C620 22 602 -14 647 -14H750
                         M644 71C677 71 659 94 702 94H734' />
                {[401, 458, 524, 585, 657, 708].map(x => <use key={x} href={`#${commit}`} x={x} y='22' />)}
                {[483, 522, 596, 641].map(x => <use key={x} href={`#${commit}`} x={x} y='119' />)}
                <use href={`#${commit}`} x='709' y='62' />
                <use href={`#${commit}`} x='702' y='94' />
            </g>

            <g stroke='currentColor'>
                <path d='M458 22C503 22 469 71 518 71H645C696 71 664 22 708 22' strokeWidth='1.9' />
                <use href={`#${commit}`} x='506' y='70' />
                <use href={`#${commit}`} x='657' y='70' />

                <ellipse cx='581' cy='71' rx='90' ry='58' fill='var(--glow)' stroke='none' />
                <rect x='524' y='38' width='114' height='66' rx='4' fill='var(--paper)' />
                <rect x='524' y='38' width='114' height='66' rx='4' fill='var(--accent-dots)' fillOpacity='.22' />

                <g transform='translate(527 0)' strokeWidth='2.5'>
                    <path d='M14 47h16m4 0h30m4 0h9M21 98h10m4 0h26m4 0h10' />
                    <path d='M21 57h19m4 0h28m4 0h8' stroke='var(--ink)' />
                    <g className='text-red-600 dark:text-red-300'>
                        <rect y='62' width='108' height='10' fill='currentColor' stroke='none' opacity='.13' />
                        <path d='M5 67h5' strokeWidth='1.25' />
                        <path d='M28 67h28m4 0h15' />
                    </g>
                    <g className='text-teal-700 dark:text-teal-300'>
                        <rect y='73' width='108' height='21' fill='currentColor' stroke='none' opacity='.13' />
                        <path d='M5 78h5m-2.5 -2.5v5M5 89h5m-2.5 -2.5v5' strokeWidth='1.25' />
                        <path d='M28 78h18m4 0h32m4 0h12M28 89h14m4 0h18' />
                    </g>
                </g>

                <circle cx='638' cy='101' r='9' fill='var(--paper)' strokeWidth='1.5' />
                <path d='M634 101l3 3 5 -6' strokeWidth='1.7' />
            </g>
        </Banner>
    )
}
