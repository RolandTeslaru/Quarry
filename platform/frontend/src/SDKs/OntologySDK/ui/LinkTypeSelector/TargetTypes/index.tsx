import { useState } from 'react'
import type { Ontology } from '@quarry/shared/domain'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ListView } from '@/components/ListView'
import { matchesSearch } from '@/hooks/useSearch'
import { Column, ColumnEmpty } from '../Column'
import { LinkTypeSelectorContext } from '../sdk/context'
import { TargetOption } from './TargetOption'



// The object types the links lead to, when they're picked here.
export function TargetTypes() {

    const [currentTab, count, actions] = LinkTypeSelectorContext.useStore((s, sdk) => [
        s.currentTab,
        s.targetRids.length,
        sdk.actions,
    ])

    return (
        <Column title='Target' count={count} onClear={actions.clearTargets}>
            {currentTab === 'all' && <AllTargets />}
            {currentTab === 'selected' && <SelectedTargets />}
        </Column>
    )
}



function AllTargets() {

    const [{ fromObjectTypeRids }, searchText, direction] = LinkTypeSelectorContext.useStore(s => [
        s.options,
        s.searchText,
        s.direction,
    ])

    const [, [request]] = LinkTypeSelectorContext.useWith(
        () => null,
        query => [
            query.objectType.getNeighbors({
                fromObjectTypeRids,
                direction,
                searchText,
            }),
        ],
    )

    if (request.isPending)
        return <TargetsSkeleton />

    if (request.isError)
        return <div className='px-3'><ErrorNotice error={request.error} /></div>

    return <TargetOptions types={request.data.objectTypes} />
}



// What's still ticked, of what was when the tab opened.
function SelectedTargets() {

    const [searchText, targetRids] = LinkTypeSelectorContext.useStore(s => [s.searchText, s.targetRids])

    const [initial] = useState(targetRids)

    const [, [request]] = LinkTypeSelectorContext.useWith(
        () => null,
        query => [query.objectType.meta.getMany(initial)],
    )

    if (request.isPending)
        return <TargetsSkeleton />

    if (request.isError)
        return <div className='px-3'><ErrorNotice error={request.error} /></div>

    const types = Object.values(request.data)
        .filter(type => targetRids.includes(type.rid))
        .filter(type => matchesSearch(`${type.name} ${type.apiName}`, searchText))

    if (!targetRids.length)
        return <ColumnEmpty icon='cube' text='No targets selected: any object counts.' />

    return <TargetOptions types={types} />
}



function TargetsSkeleton() {
    return (
        <ListView.Skeleton checkbox striped={false} count={6} iconClassName='size-5' rowClassName='px-1'
            aria-label='Loading object types'
        />
    )
}



interface TargetOptionsProps {
    types: Ontology.ObjectType.Meta[]
}



function TargetOptions({ types }: TargetOptionsProps) {
    if (!types.length)
        return <ColumnEmpty icon='search' text='No object types match.' />

    return types.map(({ rid, name, ui }) => (
        <TargetOption key={rid} rid={rid} name={name} ui={ui} />
    ))
}
