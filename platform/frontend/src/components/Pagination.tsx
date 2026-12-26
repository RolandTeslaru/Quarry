import { Button } from '@quarry/standard-ui/foundations/button'
import { cn } from '@quarry/standard-ui/utils/cn'
import { number } from '@/utils/format'

interface Props {
    offset:     number
    limit:      number
    nextOffset: number | null | undefined
    onPage:     (offset: number) => void
    className?: string
}



export function Pagination({ offset, limit, nextOffset, onPage, className }: Props) {

    if (!offset && nextOffset === null)
        return null

    const loading = nextOffset === undefined
    const current = Math.floor(offset / limit) + 1

    return (
        <nav
            data-slot='pagination'
            aria-label='Result pages'
            aria-busy={loading}
            className={cn('flex items-center justify-center gap-3 border-t py-2', className)}
        >
            <Button
                variant='minimal'
                icon='chevron-left'
                aria-label='Previous page'
                disabled={loading || !offset}
                onClick={() => onPage(Math.max(0, offset - limit))}
            />

            <span className='type-secondary whitespace-nowrap tabular-nums' aria-live='polite'>
                Page {number(current)}
            </span>

            <Button
                variant='minimal'
                icon='chevron-right'
                aria-label='Next page'
                disabled={nextOffset == null}
                onClick={() => nextOffset != null && onPage(nextOffset)}
            />
        </nav>
    )
}
