import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Icon } from '@quarry/standard-ui/icons'
import { number } from '@/utils/format'
import { ObjectFiltersContext } from '../sdk/context'

interface Props {
    step: number
}



// How many objects there are before and after the filter. Every card asks for the same counts, which are loaded once.
export function Counts({ step }: Props) {

    const [text, lockedFilters, filters] = ObjectFiltersContext.useStore(s => [s.text, s.lockedFilters, s.filters])

    const [, [counts]] = ObjectFiltersContext.useWith(
        () => null,
        query => [query.object.getFilterCounts({
            text,
            filters: [...lockedFilters, ...filters],
        })],
    )

    if (counts.isLoading)
        return <Skeleton className='h-3 w-20 bg-foreground/10' />

    if (!counts.data)
        return null

    const count = counts.data.steps[step]

    if (!count)
        return null

    return (
        <span className='flex items-center gap-1 tabular-nums'>
            {number(count.before)}
            <Icon name='chevron-right' className='size-3' />
            {number(count.after)}
        </span>
    )
}
