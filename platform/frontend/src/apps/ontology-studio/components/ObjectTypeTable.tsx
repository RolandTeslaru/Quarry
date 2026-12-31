import { useNavigate } from '@tanstack/react-router'
import type { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { InitializationStatus } from '@/SDKs/OntologySDK/ui/InitializationStatus'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { DataListView } from '@/components/DataListView'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'

const COLUMNS: DataListView.Column<Ontology.API.ObjectType.List.Request>[] = [
    { label: 'Name', sort: 'name' },
    { label: 'API name', sort: 'apiName', className: 'w-36' },
    { label: 'Properties', className: 'w-24' },
    { label: 'Last updated', sort: 'updatedAt', direction: 'desc', className: 'w-44' },
    { label: 'Actions', hidden: true, className: 'w-14' },
]

interface Props {
    list: DataListView.List<Ontology.API.ObjectType.List.Request>
}



/** Object types: what they're called in apps and in code, how many properties they have, and when they last changed. */
export function ObjectTypeTable({ list }: Props) {
    const navigate = useNavigate()

    const [, [request]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType.list(list.params)],
    )

    return (
        <DataListView.Root list={list} request={request}>
            <DataListView.Table
                onCard
                aria-label='Object types'
                request={request}
                columns={COLUMNS}
                empty='No object types yet.'
            >
                {objectType => (
                    <ListView.Row
                        key={objectType.rid}
                        onClick={() => void navigate({ to: '/ontology-studio/object-types/$rid', params: { rid: objectType.rid } })}
                    >
                        <ListView.Cell>
                            <span className='flex min-w-0 items-center gap-2'>
                                <ObjectTypeIcon ui={objectType.ui} />
                                <span className='truncate'>{objectType.name}</span>
                                <InitializationStatus status={objectType.initialization} />
                            </span>
                        </ListView.Cell>
                        <ListView.Cell secondary>{objectType.apiName}</ListView.Cell>
                        <ListView.Cell secondary>{objectType.propertyCount}</ListView.Cell>
                        <ListView.Cell secondary><DateTime value={objectType.updatedAt} /></ListView.Cell>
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



/** What a row offers: opening it, and trashing it. */
function ObjectTypeMenu({ objectType }: ObjectTypeMenuProps) {
    const navigate = useNavigate()

    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <Button variant='minimal' size='sm' icon='more' aria-label={`${objectType.name} actions`} />
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align='end' className='w-48'>
                <DropdownMenu.Item
                    onSelect={() => void navigate({ to: '/ontology-studio/object-types/$rid', params: { rid: objectType.rid } })}
                >
                    <Icon name='document-open' />
                    Open
                </DropdownMenu.Item>
                <DropdownMenu.Separator />
                <DropdownMenu.Item variant='destructive' onSelect={() => OntologySDK.dialogs.objectType.openTrash(objectType)}>
                    <Icon name='trash' />
                    Move to trash
                </DropdownMenu.Item>
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    )
}
