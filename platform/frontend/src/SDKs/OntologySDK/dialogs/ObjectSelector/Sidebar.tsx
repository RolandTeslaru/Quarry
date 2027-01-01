import { memo } from 'react'
import { cn } from '@quarry/standard-ui/utils/cn'
import { ObjectFilters } from '@/SDKs/OntologySDK/ui/ObjectFilters'
import { Checklist } from '@/SDKs/OntologySDK/ui/ObjectFilters/TypeChecklist'
import { ObjectFiltersContext } from '@/SDKs/OntologySDK/ui/ObjectFilters/sdk/context'
import { ObjectSelectorContext } from './sdk/context'



// It takes nothing, so nothing around it makes it draw again.
export const Sidebar = memo(function Sidebar() {

    const [currentTab, filters] = ObjectSelectorContext.useStore((s, sdk) => [s.currentTab, sdk.filters])

    const isSelected = currentTab === 'selected'

    return (
        <>
            {/* Hidden on the Selected tab, as in the content. */}
            <div className={cn('flex min-h-0 flex-1 flex-col', isSelected && 'hidden')}>
                <ObjectFilters side='left' sdk={filters.all} />
            </div>

            {isSelected && (
                <ObjectFiltersContext value={filters.selected}>
                    <SelectedTypes />
                </ObjectFiltersContext>
            )}
        </>
    )
})



// The ticked objects are only narrowed by type: nothing else about them is here.
function SelectedTypes() {

    const rids = ObjectSelectorContext.useStore(s => s.selectors.selectedTypeRids(s))

    return <Checklist rids={rids} />
}
