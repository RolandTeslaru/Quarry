import { useState } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Select } from '@quarry/standard-ui/foundations/select'
import { Icon, isBrandIconName } from '@quarry/standard-ui/icons'
import type { Keychain } from '@quarry/shared/domain'
import { KeychainSDK } from '../sdk'

interface Props {
    /** Only credentials of this template are offered, and a new one is of it. */
    templateId:    Keychain.Credential.Template.Id
    value:         Keychain.Credential.Rid | null
    onValueChange: (rid: Keychain.Credential.Rid) => void
    id?:           string
    disabled?:     boolean
    className?:    string
}

/**
 * A select of the Keychain credentials of one template, loading them itself.
 * Its list ends with "Create new … credential", Keychain's dialog on top of
 * this one, so nobody leaves for Keychain to make one.
 *
 *   <CredentialSelector templateId={definition.credentialTemplateId} value={rid} onValueChange={setRid} />
 */
export function CredentialSelector({ templateId, value, onValueChange, id, disabled, className }: Props) {
    const [[credentials, template], [credentialsRequest, templatesRequest]] = KeychainSDK.useWith(
        state => [state.credentials, state.templates[templateId]],
        query => [query.credentials, query.templates],
    )

    const matching = credentials.filter(credential => credential.templateId === templateId)

    // Open in our hands: it closes before Keychain's dialog opens over it.
    const [open, setOpen] = useState(false)

    const pending = credentialsRequest.isPending || templatesRequest.isPending

    const placeholder = pending
        ? 'Loading credentials…'
        : matching.length === 0 ? `No ${template.displayName} credential yet` : 'Choose a credential…'

    function create() {
        setOpen(false)
        KeychainSDK.dialogs.credential.openCreate({ template })
    }

    return (
        <Select.Root
            open={open}
            onOpenChange={setOpen}
            value={value ?? ''}
            onValueChange={rid => onValueChange(rid as Keychain.Credential.Rid)}
            disabled={disabled || pending}
        >
            <Select.Trigger id={id} size='default' className={className}>
                <Select.Value placeholder={placeholder} />
            </Select.Trigger>
            {/* Radix renders the list while closed too; it needs the template, so not before it's loaded. */}
            {!pending && (
                <Select.Content>
                    {matching.map(credential => (
                        <Select.Item key={credential.rid} value={credential.rid}>
                            <span className='flex items-center gap-2'>
                                {isBrandIconName(template.icon) && <Icon name={template.icon} />}
                                {credential.name}
                            </span>
                        </Select.Item>
                    ))}

                    {matching.length > 0 && <Select.Separator />}

                    <Button variant='minimal' icon='plus' className='w-full justify-start' onClick={create}>
                        Create new {template.displayName} credential
                    </Button>
                </Select.Content>
            )}
        </Select.Root>
    )
}
