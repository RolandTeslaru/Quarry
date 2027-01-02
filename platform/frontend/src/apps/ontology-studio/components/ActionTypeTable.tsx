import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { ResourceMenu } from '@/SDKs/LibrarySDK/ui/ResourceMenu'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ActionTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { DataListView } from '@/components/DataListView'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'
import { StackedDropdownMenu } from '@/components/StackedMenu'
import { KIND_LABELS } from '../constants'
import { ObjectTypeDropdown } from './ObjectTypeDropdown'
import { ObjectTypeName } from './ObjectTypeName'

const COLUMNS: DataListView.Column<Ontology.API.ActionType.List.Request>[] = [
    { label: 'Name', sort: 'name' },
    { label: 'Object types', className: 'w-36', filter: { by: 'objectTypeRids', dropdown: ObjectTypeDropdown } },
    { label: 'Action', className: 'w-28' },
    { label: 'Last updated', sort: 'updatedAt', direction: 'desc', className: 'w-44' },
    { label: 'Actions', hidden: true, className: 'w-14' },
]

interface Props {
    list: DataListView.List<Ontology.API.ActionType.List.Request>
}



/** Action types: the object types each writes and how, and when it last changed. */
export function ActionTypeTable({ list }: Props) {
    const [, [request]] = OntologySDK.useWith(
        () => null,
        query => [query.actionType.list(list.params)],
    )

    return (
        <DataListView.Root list={list} request={request}>
            <DataListView.Table
                onCard
                aria-label='Action types'
                request={request}
                columns={COLUMNS}
                empty='No action types yet.'
            >
                {(actionType, { objectTypes = {} }) => (
                    <ListView.Row key={actionType.rid}>
                        <ListView.Cell>
                            <span className='flex items-center gap-2'>
                                <ActionTypeIcon ui={actionType.ui} />
                                {actionType.name}
                            </span>
                        </ListView.Cell>
                        <ListView.Cell>
                            <span className='flex items-center gap-3'>
                                {Ontology.ActionType.getObjectTypeRids(actionType).map(rid => (
                                    <ObjectTypeName key={rid} objectType={objectTypes[rid]} />
                                ))}
                            </span>
                        </ListView.Cell>
                        <ListView.Cell secondary>{actionType.effects.map(effect => KIND_LABELS[effect.kind]).join(', ')}</ListView.Cell>
                        <ListView.Cell secondary><DateTime value={actionType.updatedAt} /></ListView.Cell>
                        <ListView.Cell>
                            <ActionTypeMenu actionType={actionType} />
                        </ListView.Cell>
                    </ListView.Row>
                )}
            </DataListView.Table>

            <DataListView.Pagination />
        </DataListView.Root>
    )
}



interface ActionTypeMenuProps {
    actionType: Ontology.ActionType
}



/** What a row offers: executing it, and what any resource does. */
function ActionTypeMenu({ actionType }: ActionTypeMenuProps) {
    return (
        <StackedDropdownMenu
            align='end'
            trigger={<Button variant='minimal' size='sm' icon='more' aria-label={`${actionType.name} actions`} />}
        >
            <DropdownMenu.Item onSelect={() => OntologySDK.dialogs.actionType.openExecute(actionType)}>
                <Icon name='take-action' />
                Execute…
            </DropdownMenu.Item>
            <DropdownMenu.Separator />
            <ResourceMenu.Items resource={actionType} exclude={['openIn', 'move']} />
        </StackedDropdownMenu>
    )
}
