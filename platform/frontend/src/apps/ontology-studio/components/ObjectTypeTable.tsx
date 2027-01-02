import { useEffect, useMemo } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { ResourceMenu } from '@/SDKs/LibrarySDK/ui/ResourceMenu'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { OBJECT_TYPE_STATUSES, ObjectTypeStatus } from '@/SDKs/OntologySDK/ui/ObjectTypeStatus'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { DataListView } from '@/components/DataListView'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'
import { StackedDropdownMenu } from '@/components/StackedMenu'
import { useTask } from '@/hooks/useTask'

const STATUS_OPTIONS = Ontology.ObjectType.Status.options.map(status => ({
    value: status,
    ...OBJECT_TYPE_STATUSES[status],
}))

const COLUMNS: DataListView.Column<Ontology.API.ObjectType.List.Request>[] = [
    { label: 'Name', sort: 'name' },
    { label: 'API name', sort: 'apiName', className: 'w-36' },
    { label: 'Last updated', sort: 'updatedAt', direction: 'desc', className: 'w-44' },
    {
        label:      'Status',
        className:  'w-28 text-center',
        sort:       'status',
        sortLabels: { asc: 'Failed first', desc: 'Indexed first' },
        filter:     { by: 'statuses', options: STATUS_OPTIONS },
    },
    { label: 'Actions', hidden: true, className: 'w-14' },
]

interface Props {
    list: DataListView.List<Ontology.API.ObjectType.List.Request>
}



/** Object types: what they're called in apps and in code, when they last changed, and whether they're indexed. */
export function ObjectTypeTable({ list }: Props) {
    const navigate = useNavigate()

    const [, [request]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType.list(list.params)],
    )

    const { data: page } = request

    // One string, so that reading the same rows again keeps the subscription.
    const shown = useMemo(() => {
        if (!page)
            return ''

        return page.items.map(({ rid }) => rid).sort().join()
    }, [page])

    useEffect(() => {
        const rids = shown.split(',') as Ontology.ObjectType.Rid[]

        if (shown)
            return OntologySDK.actions.objectType.followIndexation(rids)
    }, [shown])

    return (
        <DataListView.Root list={list} request={request}>
            <DataListView.Table
                onCard
                aria-label='Object types'
                request={request}
                columns={COLUMNS}
                empty='No object types yet.'
            >
                {(objectType, { statuses = {} }) => (
                    <ListView.Row
                        key={objectType.rid}
                        onClick={() => void navigate({ to: '/ontology-studio/object-types/$rid', params: { rid: objectType.rid } })}
                    >
                        <ListView.Cell>
                            <span className='flex min-w-0 items-center gap-2'>
                                <ObjectTypeIcon ui={objectType.ui} />
                                <span className='truncate'>{objectType.name}</span>
                            </span>
                        </ListView.Cell>
                        <ListView.Cell secondary>{objectType.apiName}</ListView.Cell>
                        <ListView.Cell secondary><DateTime value={objectType.updatedAt} /></ListView.Cell>
                        <ListView.Cell className='text-center'><ObjectTypeStatus status={statuses[objectType.rid]} /></ListView.Cell>
                        {/* The menu's clicks reach the row through its portal: they stop here. */}
                        <ListView.Cell onClick={event => event.stopPropagation()}>
                            <ObjectTypeMenu objectType={objectType} />
                        </ListView.Cell>
                    </ListView.Row>
                )}
            </DataListView.Table>

            <DataListView.Pagination />
        </DataListView.Root>
    )
}



interface ObjectTypeMenuProps {
    objectType: Ontology.ObjectType.Meta
}



/** What a row offers: opening it, indexing it, and trashing it. */
function ObjectTypeMenu({ objectType }: ObjectTypeMenuProps) {

    const navigate     = useNavigate()
    const [, withTask] = useTask()
    const { actions }  = OntologySDK

    const { rid, initialization } = objectType

    return (
        <StackedDropdownMenu
            align='end'
            trigger={<Button variant='minimal' size='sm' icon='more' aria-label={`${objectType.name} actions`} />}
        >
            <DropdownMenu.Item
                onSelect={() => void navigate({ to: '/ontology-studio/object-types/$rid', params: { rid } })}
            >
                <Icon name='document-open' />
                Open
            </DropdownMenu.Item>
            {initialization === 'failed' && (
                <DropdownMenu.Item onSelect={withTask(() => actions.objectType.retryInitialization(rid))}>
                    <Icon name='refresh' />
                    Retry initialization
                </DropdownMenu.Item>
            )}
            {initialization !== 'failed' && (
                <DropdownMenu.Item
                    disabled={initialization === 'pending'}
                    onSelect={withTask(() => actions.objectType.startIndexation(objectType))}
                >
                    <Icon name='anvil' />
                    Index
                </DropdownMenu.Item>
            )}
            <ResourceMenu.Items resource={objectType} exclude={['move']} />
        </StackedDropdownMenu>
    )
}
