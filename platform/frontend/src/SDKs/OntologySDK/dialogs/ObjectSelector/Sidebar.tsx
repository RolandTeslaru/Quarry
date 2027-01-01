import { memo } from 'react'
import { keepPreviousData } from '@tanstack/react-query'
import { cn } from '@quarry/standard-ui/utils/cn'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ObjectFilters } from '@/SDKs/OntologySDK/ui/ObjectFilters'
import { getTypeRids } from '@/SDKs/OntologySDK/ui/ObjectFilters/filters'
import { TypeChecklist } from '@/SDKs/OntologySDK/ui/ObjectFilters/type-checklist'
import { ObjectSelectorContext } from './sdk/context'



// It takes nothing, so nothing around it makes it draw again.
export const Sidebar = memo(function Sidebar() {

    const [options, currentTab, view, request, canChoose, objectTypeRid, actions] = ObjectSelectorContext.useStore(s => [
        s.options,
        s.currentTab,
        s.views.selected,
        s.selectors.searchRequest(s),
        s.selectors.canChoose(s),
        s.selectors.objectTypeRid(s),
        s.actions,
    ])

    const { filters = [] } = options

    const lockedTypeRids = getTypeRids(filters)

    const [, [types, results, objectType]] = ObjectSelectorContext.useWith(
        () => null,
        query => [
            query.objectType.meta.getMany(getTypeRids(request.filters)),

            // The list's first page also says which object types match. The last ones stay while another search loads.
            {
                ...query.object.quickSearch(request),
                placeholderData: keepPreviousData,
            },
            OntologySDK.query.objectType.get(objectTypeRid),
        ],
    )

    const reviewing = currentTab === 'selected'

    let typeRids = results.data?.objectTypeRids

    if (lockedTypeRids.length)
        typeRids = lockedTypeRids

    let lockedCount = filters.length

    // A condition's filters only show what it matches.
    if (!canChoose)
        lockedCount = request.filters.length

    return (
        <>
            {/* Only hidden on the Selected tab, so it's as it was on the way back. */}
            <div className={cn('flex min-h-0 flex-1 flex-col', reviewing && 'hidden')}>
                <ObjectFilters
                    side='left'
                    request={request}
                    lockedCount={lockedCount}
                    readOnly={!canChoose}
                    typeRids={typeRids}
                    types={types.data}
                    objectType={objectType.data}
                    loading={types.isLoading || objectType.isLoading}
                    onChange={actions.view.setFilters}
                />
            </div>
            {reviewing && (
                <TypeChecklist
                    request={view}
                    typeRids={typeRids}
                    onChange={actions.view.setFilters}
                />
            )}
        </>
    )
})
