import { Button } from '@quarry/standard-ui/foundations/button'
import { Badge } from '@quarry/standard-ui/foundations/Badge'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Icon } from '@quarry/standard-ui/icons'
import type { Keychain } from '@quarry/shared/domain'
import { KeychainSDK } from '@/SDKs/KeychainSDK/sdk'
import { ResourceMenu } from '@/SDKs/LibrarySDK/ui/ResourceMenu'
import { DataListView } from '@/components/DataListView'
import { DateTime } from '@/components/DateTime'
import { Empty } from '@/components/Empty'
import { ListView } from '@/components/ListView'
import { StackedDropdownMenu } from '@/components/StackedMenu'

const COLUMNS: DataListView.Column<Keychain.API.Credential.List.Request>[] = [
    { label: 'Name', sort: 'name' },
    { label: 'Credential type', className: 'w-48' },
    { label: 'Updated', sort: 'updatedAt', direction: 'desc', className: 'w-56' },
    { label: 'Actions', hidden: true, className: 'w-14' },
]

interface CredentialTableProps {
    list:      DataListView.List<Keychain.API.Credential.List.Request>
    templates: KeychainSDK.State['templates']
    onEdit:    (credential: Keychain.Credential) => void
}

export function CredentialTable({ list, templates, onEdit }: CredentialTableProps) {
    const [, [request]] = KeychainSDK.useWith(
        () => null,
        query => [query.credential.list(list.params)],
    )

    return (
        <DataListView.Root list={list} request={request}>
            <DataListView.Table
                onCard
                aria-label='Credentials'
                request={request}
                columns={COLUMNS}
                empty={
                    <Empty
                        icon='key'
                        title='A secure home for your connections'
                        description='Add a credential to connect a source. Viewers can use it without revealing its values.'
                    />
                }
            >
                {credential => (
                    <ListView.Row key={credential.rid}>
                        <ListView.Cell className='font-medium'>{credential.name}</ListView.Cell>
                        <ListView.Cell>
                            <Badge variant='secondary'>{templates[credential.templateId]?.displayName ?? credential.templateId}</Badge>
                        </ListView.Cell>
                        <ListView.Cell secondary><DateTime value={credential.updatedAt} /></ListView.Cell>
                        <ListView.Cell>
                            <CredentialMenu
                                credential={credential}
                                canEdit={!!templates[credential.templateId]}
                                onEdit={() => onEdit(credential)}
                            />
                        </ListView.Cell>
                    </ListView.Row>
                )}
            </DataListView.Table>

            <DataListView.Pagination />
        </DataListView.Root>
    )
}

interface CredentialMenuProps {
    credential: Keychain.Credential
    /** Its template is loaded: the values form is built from it. */
    canEdit:    boolean
    onEdit:     () => void
}

function CredentialMenu({ credential, canEdit, onEdit }: CredentialMenuProps) {
    return (
        <StackedDropdownMenu
            align='end'
            trigger={<Button variant='minimal' size='sm' icon='more' aria-label={`${credential.name} actions`} />}
        >
            <DropdownMenu.Item disabled={!canEdit} onSelect={onEdit}>
                <Icon name='key' />
                Edit values…
            </DropdownMenu.Item>
            <DropdownMenu.Separator />
            <ResourceMenu.Items resource={credential} exclude={['openIn', 'move']} />
        </StackedDropdownMenu>
    )
}
