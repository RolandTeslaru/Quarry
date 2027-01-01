import type { ReactNode } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { ScrollArea } from '@quarry/standard-ui/foundations/scrollArea'
import { cn } from '@quarry/standard-ui/utils/cn'
import { ErrorNotice } from '@/components/ErrorNotice'
import { AddFilter } from './AddFilter'
import { FilterCard } from './FilterCard'
import type { ObjectFiltersLocalSDK } from './sdk'
import { ObjectFiltersContext } from './sdk/context'
import { StartingTypes } from './StartingTypes'
import { TypeChecklist } from './TypeChecklist'

interface LayoutProps {
    // The side of the screen they're on.
    side?:                'left' | 'right'
    backgroundClassName?: string

    // Between the filters and the button that adds one.
    children?: ReactNode
}

interface Props extends LayoutProps {
    sdk: ObjectFiltersLocalSDK
}

// An edit opens beside the cards, over the page.
const EDIT_SIDES = {
    left:  'right',
    right: 'left',
} as const



// The filters that narrow down objects, as cards in the order they apply. Their owner makes the SDK from a part of its
// own store, or with `useObjectFiltersSDK` when it has no store.
export function ObjectFilters({ sdk, ...layout }: Props) {
    return (
        <ObjectFiltersContext value={sdk}>
            <CardsList {...layout} />
        </ObjectFiltersContext>
    )
}



function CardsList({ side = 'right', backgroundClassName, children }: LayoutProps) {

    const [lockedFilters, filters, canAdd] = ObjectFiltersContext.useStore(s => [
        s.lockedFilters,
        s.filters,
        s.selectors.canAdd(s),
    ])

    const isEmpty = !lockedFilters.length && !filters.length

    if (isEmpty && side === 'left')
        return <TypeChecklist />

    return (
        <>
            <ScrollArea.Root className={cn('min-h-0 flex-1', backgroundClassName)}>
                <div className='p-2'>
                    {isEmpty && <StartingTypes />}

                    <ol
                        className='flex flex-col gap-2
                            [--floating-pointer-width:56px] [--floating-pointer-height:20px]'
                    >
                        {lockedFilters.map((filter, step) => (
                            <FilterCard key={step} filter={filter} step={step} />
                        ))}
                        {filters.map((filter, position) => (
                            <FilterCard
                                key={lockedFilters.length + position}
                                filter={filter}
                                step={lockedFilters.length + position}
                                position={position}
                                editSide={EDIT_SIDES[side]}
                            />
                        ))}
                    </ol>

                    {!isEmpty && <CountsError />}
                </div>
            </ScrollArea.Root>

            {children}

            {canAdd && <AddFilter canClear={side === 'left'} />}
        </>
    )
}



function CountsError() {

    const [text, lockedFilters, filters] = ObjectFiltersContext.useStore(s => [s.text, s.lockedFilters, s.filters])

    const [, [counts]] = ObjectFiltersContext.useWith(
        () => null,
        query => [query.object.getFilterCounts({
            text,
            filters: [...lockedFilters, ...filters],
        })],
    )

    if (!counts.isError)
        return null

    return (
        <div className='mt-2'>
            <ErrorNotice error={counts.error} />
            <Button size='sm' icon='refresh' onClick={() => void counts.refetch()}>
                Retry counts
            </Button>
        </div>
    )
}
