import { useState } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Select } from '@quarry/standard-ui/foundations/select'
import { Icon, isBrandIconName } from '@quarry/standard-ui/icons'
import type { Keychain } from '@quarry/shared/domain'
import { Pagination } from '@/components/Pagination'
import { ErrorNotice } from '@/components/ErrorNotice'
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

    const [open, setOpen] = useState(false)

    const [template, [templates, selected]] = KeychainSDK.useWith(
        state => state.templates[templateId],
        query => [
            query.credential.listTemplates,
            query.credential.get(value),
        ],
    )

    const credentials = Pagination.useScroll(
        offset => KeychainSDK.query.credential.list({ templateId, offset }),
        { enabled: open },
    )

    const pending = templates.isPending || selected.isLoading

    // The list only loads when opened, so until then there's no count.
    const count = credentials.data && credentials.data.pages[0].credentials.length

    let placeholder = 'Choose a credential…'

    if (templates.isError || selected.isError)
        placeholder = 'Could not load credential'
    else if (pending)
        placeholder = 'Loading credentials…'
    else if (count === 0)
        placeholder = `No ${template.displayName} credential yet`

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
                <Select.Value placeholder={placeholder}>
                    {selected.data && selected.data.name}
                </Select.Value>
            </Select.Trigger>

            {/* Radix mounts closed content too, before the template has loaded. */}
            {!pending && templates.isSuccess && (
                <Select.Content>
                    <ErrorNotice error={selected.error} />

                    <Pagination.QueryResult
                        request={credentials}
                        skeleton={<p className='px-2 py-1.5 type-secondary'>Loading credentials…</p>}
                    >
                        {({ pages }) => pages
                            .flatMap(page => page.credentials)
                            .map(({ rid, name }) => (
                                <Select.Item key={rid} value={rid}>
                                    <span className='flex items-center gap-2'>
                                        {isBrandIconName(template.icon) && <Icon name={template.icon} />}
                                        {name}
                                    </span>
                                </Select.Item>
                            ))}
                    </Pagination.QueryResult>

                    {!!count && <Select.Separator />}

                    <Button variant='minimal' icon='plus' className='w-full justify-start' onClick={create}>
                        Create new {template.displayName} credential
                    </Button>
                </Select.Content>
            )}
        </Select.Root>
    )
}
