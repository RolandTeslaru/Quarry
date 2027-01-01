import { Button } from '@quarry/standard-ui/foundations/button'
import { ObjectFiltersContext } from './sdk/context'
import { FilterDropdown } from './FilterDropdown'

interface Props {
    canClear: boolean
}



export function AddFilter({ canClear }: Props) {

    const [count, objectTypeRid, actions] = ObjectFiltersContext.useStore((s, sdk) => [
        s.filters.length,
        s.selectors.objectTypeRid(s),
        sdk.actions,
    ])

    let label = 'Filter by type'

    if (objectTypeRid)
        label = 'Add filter'

    return (
        <div className='flex shrink-0 items-center gap-2 border-t p-2'>
            {canClear && count > 0 && (
                <Button
                    variant='minimal'
                    icon='trash'
                    aria-label='Clear all filters'
                    onClick={actions.clear}
                />
            )}

            <FilterDropdown position={count} allowLinkedTo>
                <Button intent='primary' className='min-w-0 flex-1' endIcon='caret-up'>
                    {label}
                </Button>
            </FilterDropdown>
        </div>
    )
}
