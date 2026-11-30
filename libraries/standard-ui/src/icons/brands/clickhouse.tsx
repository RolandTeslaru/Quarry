import type { SVGProps } from 'react'

// The ClickHouse bars, from ClickHouse (clickhouse.svg).
export default function ClickHouse(props: SVGProps<SVGSVGElement>) {
    return (
        <svg xmlns='http://www.w3.org/2000/svg' viewBox='0 28.4 512 455.2' {...props}>
            <path fill='#f00' d='M0 426.7h56.9v56.9H0z' />
            <path fill='#fc0' d='M0 28.4h56.9v398.2H0zm113.8 0h56.9v455.1h-56.9zm113.8 0h56.9v455.1h-56.9zm113.7 0h56.9v455.1h-56.9zm113.8 184.9H512v85.3h-56.9z' />
        </svg>
    )
}
