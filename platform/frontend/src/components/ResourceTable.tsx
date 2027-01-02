import type { ComponentProps } from 'react'
import { useNavigate } from '@tanstack/react-router'
import type { Library } from '@quarry/shared/domain'
import { ResourceMenu } from '@/SDKs/LibrarySDK/ui/ResourceMenu'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { DataListView } from './DataListView'
import { DateTime } from './DateTime'
import { ListView } from './ListView'
import { ResourceIcon } from './ResourceIcon'

const COLUMNS: DataListView.Column<Library.API.Resource.List.Request>[] = [
    { label: 'Name', sort: 'name' },
    { label: 'Last updated', sort: 'updatedAt', direction: 'desc', className: 'w-56' },
    { label: 'Actions', hidden: true, className: 'w-14' },
]

interface Props extends Pick<ComponentProps<typeof DataListView.Root>, 'list'> {
    request: DataListView.Request<Library.Resource.Base>
    /** What they are, in the plural: `constellations`. */
    noun:    string
    empty:   string
}



/** One type's resources, by name or last update: an app's own, on its home, whose toolbar has the search. */
export function ResourceTable({ list, request, noun, empty }: Props) {

    const navigate = useNavigate()

    return (
        <DataListView.Root list={list} request={request}>
            <DataListView.Table onCard aria-label={`All ${noun}`} request={request} columns={COLUMNS} empty={empty}>
                {resource => (
                    <ListView.Row
                        key={resource.rid}
                        onClick={() => void navigate(resourceRoute(resource.type, resource.rid))}
                    >
                        <ListView.Cell>
                            <span className='flex min-w-0 items-center gap-2'>
                                <ResourceIcon type={resource.type} size='sm' />
                                <span className='truncate'>{resource.name}</span>
                            </span>
                        </ListView.Cell>
                        <ListView.Cell secondary><DateTime value={resource.updatedAt} /></ListView.Cell>
                        {/* The menu's clicks reach the row through its portal: they stop here. */}
                        <ListView.Cell onClick={event => event.stopPropagation()}>
                            <ResourceMenu.RowMenu resource={resource} onOpen={() => void navigate(resourceRoute(resource.type, resource.rid))} />
                        </ListView.Cell>
                    </ListView.Row>
                )}
            </DataListView.Table>

            <DataListView.Pagination />
        </DataListView.Root>
    )
}
