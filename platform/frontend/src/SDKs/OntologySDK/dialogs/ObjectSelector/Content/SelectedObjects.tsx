import { useState } from 'react'
import { keepPreviousData } from '@tanstack/react-query'
import { Empty } from '@/components/Empty'
import { ErrorNotice } from '@/components/ErrorNotice'
import { NextPageLoader } from '@/components/Pagination/next-page-loader'
import type { ViewOptionsState } from '@/hooks/useViewOptions'
import { ObjectSelectorContext } from '../sdk/context'
import { getObjectTypeRids } from '../sdk/queries'
import { ObjectList, ObjectListSkeleton } from './ObjectList'

// How many more rows to draw on reaching the end.
const ROWS = 50

interface Props {
    viewOptions: ViewOptionsState
}



// The ticked objects. They're already here, so only their types are loaded.
export function SelectedObjects({ viewOptions }: Props) {

    const [chosen, objects] = ObjectSelectorContext.useStore(s => [
        s.chosen,
        s.selectors.selectedObjects(s),
    ])

    const [rows, setRows] = useState(ROWS)

    // Unticking the last object of a type asks for fewer types. The ones here will do until then.
    const [, [types]] = ObjectSelectorContext.useWith(
        () => null,
        query => [{
            ...query.objectType.meta.getMany(getObjectTypeRids(chosen.values())),
            placeholderData: keepPreviousData,
        }],
    )

    if (!chosen.size)
        return (
            <Empty
                icon='select'
                title='No objects selected'
                description='Select objects in the All tab to see them here.'
            />
        )

    if (types.isPending)
        return <ObjectListSkeleton viewOptions={viewOptions} />

    const end = {
        hasNextPage:        rows < objects.length,
        isFetchingNextPage: false,
        fetchNextPage:      () => setRows(rows + ROWS),
    }

    return (
        <>
            <ErrorNotice error={types.error} />
            <ObjectList items={objects.slice(0, rows)} types={types.data} viewOptions={viewOptions} />
            <NextPageLoader request={end} skeleton={null} />
        </>
    )
}
