import { Button } from '@quarry/standard-ui/foundations/button'
import { Badge } from '@quarry/standard-ui/foundations/Badge'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Icon } from '@quarry/standard-ui/icons'
import type { Keychain } from '@quarry/shared/domain'
import { KeychainSDK } from '@/SDKs/KeychainSDK/sdk'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { DataListView } from '@/components/DataListView'
import { DateTime } from '@/components/DateTime'
import { Empty } from '@/components/Empty'
import { ListView } from '@/components/ListView'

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
                items={request.data?.credentials}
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
    function rename() {
        LibrarySDK.dialogs.resource.openRename(credential, (credential, request) => KeychainSDK.actions.credential.rename(credential, request))
    }

    function trash() {
        LibrarySDK.dialogs.resource.openTrash(credential, () => KeychainSDK.actions.credential.trash(credential))
    }

    return (
        <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
                <Button variant='minimal' size='sm' icon='more' aria-label={`${credential.name} actions`} />
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align='end' className='w-48'>
                <DropdownMenu.Item disabled={!canEdit} onSelect={onEdit}>
                    <Icon name='key' />
                    Edit values…
                </DropdownMenu.Item>
                <DropdownMenu.Item onSelect={rename}>
                    <Icon name='edit' />
                    Rename…
                </DropdownMenu.Item>
                <DropdownMenu.Separator />
                <DropdownMenu.Item variant='destructive' onSelect={trash}>
                    <Icon name='trash' />
                    Move to trash
                </DropdownMenu.Item>
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    )
}
