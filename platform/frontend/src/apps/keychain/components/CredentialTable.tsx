import { Button } from '@quarry/standard-ui/foundations/button'
import { Badge } from '@quarry/standard-ui/foundations/Badge'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Icon } from '@quarry/standard-ui/icons'
import type { Keychain } from '@quarry/shared/domain'
import { KeychainSDK } from '@/SDKs/KeychainSDK/sdk'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { DateTime } from '@/components/DateTime'
import { ListView } from '@/components/ListView'

interface CredentialTableProps {
    credentials: Keychain.Credential[]
    templates:   KeychainSDK.State['templates']
    onEdit:      (credential: Keychain.Credential) => void
}

export function CredentialTable({ credentials, templates, onEdit }: CredentialTableProps) {
    return (
        <ListView.Root onCard>
            <ListView.Header>
                <ListView.Column>Name</ListView.Column>
                <ListView.Column className='w-48'>Credential type</ListView.Column>
                <ListView.Column className='w-56'>Updated</ListView.Column>
                <ListView.Column className='w-14'><span className='sr-only'>Actions</span></ListView.Column>
            </ListView.Header>
            <ListView.Body>
                {credentials.map(credential => (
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
                ))}
            </ListView.Body>
        </ListView.Root>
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
