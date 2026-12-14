import { Banner } from '@/AppKit/Banner'

const FOLDER = 'M0 0v-68q0 -5 5 -3l12 5q3 1 4 5l2 5 54 24q4 2 4 6v60Z'



export function CardCatalogue() {
    return (
        <Banner
            grid='isometric'
            className='text-yellow-600 dark:text-amber-400 [--ink:var(--color-sky-800)] dark:[--ink:var(--color-sky-300)]'
        >
            <g opacity='.25' strokeDasharray='1 3'>
                {Array.from({ length: 8 }, (_, index) => (
                    <path key={index} d={`M310 ${index * 26 + 20}l490 -218`} />
                ))}
            </g>

            {Array.from({ length: 23 }, (_, index) => {
                const selected = index === 13
                const gap      = (index > 6 ? 16 : 0) + (index > 13 ? 22 : 0)
                const x        = 730 - 14 * index - gap

                let y = 24 + (730 - x) * .444

                if (selected)
                    y -= 27
                else if (index === 6 || index === 17)
                    y -= 13

                return (
                    <g
                        key={index}
                        transform={`translate(${x} ${y})`}
                        stroke={selected ? 'currentColor' : 'var(--ink)'}
                        opacity={selected ? 1 : .4 + .46 * Math.sin(index / 21 * Math.PI)}
                    >
                        <path d={FOLDER} fill='var(--paper)' fillOpacity='.9' />
                        <path d={FOLDER} fill={selected ? 'var(--accent-dots)' : 'var(--dots)'} />
                        <path d='M5 -64l11 5' strokeWidth='2' />
                        <path d='M0 -49l81 36' opacity='.65' />
                        {selected && <path d='M9 -36l49 22M9 -31l33 15M9 -26l45 20M9 -21l24 11' />}
                    </g>
                )
            })}

            <path d='M532 0v19M613 0v58' stroke='currentColor' strokeDasharray='2 3' opacity='.55' />
        </Banner>
    )
}
