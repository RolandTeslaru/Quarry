import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { Icon, isBrandIconName } from '@quarry/standard-ui/icons'
import { Keychain, Library } from '@quarry/shared/domain'
import { errorMessage } from '@/SDKs/api'
import { ResourceInput } from '@/SDKs/LibrarySDK/ui/ResourceInput'
import { ErrorNotice } from '@/components/ErrorNotice'
import { GalleryDialog } from '@/components/GalleryDialog'
import { ResourceIcon } from '@/components/ResourceIcon'
import { JSONFieldSchemaRenderer, defaults } from '@/components/JSONFieldSchemaRenderer'
import { KeychainSDK } from '../sdk'

// The create request, with what the form says when a field is missing.
const Schema = Keychain.API.Credential.Create.Request.extend({
    name:      z.string().trim().min(1, 'Name the credential').pipe(Library.Resource.Name),
    parentRid: z.string({ error: 'Choose a project or folder' }).pipe(Library.Resource.Rid),
})

type FormInput  = z.input<typeof Schema>
type FormOutput = z.output<typeof Schema>

const STEPS = [
    { id: 'details',    title: 'Details',    description: 'Its name, and where it lives in the Library.' },
    { id: 'connection', title: 'Connection', description: 'How to reach the system, and as whom.' },
] as const

type StepId = (typeof STEPS)[number]['id']

/** What each step asks for — validated before Next leaves it. */
const FIELDS: Record<StepId, (keyof FormInput)[]> = {
    details:    ['name', 'parentRid'],
    connection: ['values'],
}

const GALLERY_DIALOG_ID = 'credential-gallery'

/** A new credential: first its type, from every template; then that template's wizard, over it. */
export function openCredentialGalleryDialog(args: { parentRid?: Library.Resource.Rid } = {}) {
    DialogSDK.actions.push(GALLERY_DIALOG_ID, dialog => (
        <CredentialGallery parentRid={args.parentRid} dialog={dialog} />
    ))
}

interface CreateArgs {
    template:   Keychain.Credential.Template
    parentRid?: Library.Resource.Rid
    /** After it's saved: the gallery closes itself here. */
    onCreated?: () => void
}

/** A new credential of one template: its name and location, then its values. */
export function openCreateCredentialDialog(args: CreateArgs) {
    DialogSDK.actions.push('create-credential', dialog => (
        <CredentialWizard {...args} dialog={dialog} />
    ))
}

interface GalleryProps {
    parentRid?: Library.Resource.Rid
    dialog:     DialogSDK.TemplateProps
}

/** Every credential template as a card, searchable; picking one opens its wizard. */
function CredentialGallery({ parentRid, dialog }: GalleryProps) {
    const [templates, [templatesRequest]] = KeychainSDK.useWith(
        state => state.templates,
        query => [query.credential.listTemplates],
    )

    const items = Object.values(templates).map(template => ({
        id:    template.id,
        title: template.displayName,
        icon:  <TemplateIcon template={template} />,
    }))

    function pick(id: Keychain.Credential.Template.Id) {
        openCreateCredentialDialog({
            template:  templates[id],
            parentRid,
            onCreated: () => DialogSDK.actions.pop(dialog.entry.dialogId),
        })
    }

    return (
        <GalleryDialog
            dialog={dialog}
            title='New credential'
            description='Choose the kind of login to create.'
            noun='credential type'
            items={items}
            request={templatesRequest}
            onPick={pick}
        />
    )
}

/** Its brand logo; the credential icon for a type that has none yet. */
function TemplateIcon({ template }: { template: Keychain.Credential.Template }) {
    return isBrandIconName(template.icon)
        ? <Icon name={template.icon} size={32} />
        : <ResourceIcon type='credential' size='sm' />
}

interface WizardProps extends CreateArgs {
    dialog: DialogSDK.TemplateProps
}

function CredentialWizard({ template, parentRid, onCreated, dialog }: WizardProps) {
    const form = useForm<FormInput, unknown, FormOutput>({
        resolver:      zodResolver(Schema),
        defaultValues: {
            templateId: template.id,
            name:       '',
            parentRid,
            values:     defaults(template.fieldsSchema),
        },
    })

    const submitting = form.formState.isSubmitting

    async function submit(values: FormOutput) {
        try {
            const credential = await KeychainSDK.actions.credential.create(values)

            NotificationSDK.toast.success(`Saved credential ${credential.name}`)
            DialogSDK.actions.pop(dialog.entry.dialogId)
            onCreated?.()
        }
        catch (error) {
            form.setError('root', { message: errorMessage(error) })
        }
    }

    return (
        <Form.Root {...form}>
            <DialogSDK.WizardTemplate
                {...dialog}
                // The type's name alone: 'New … credential' wraps in the sidebar; Keychain and the steps say the rest.
                title={template.displayName}
                icon={isBrandIconName(template.icon) ? template.icon : undefined}
                steps={STEPS}
                onNext={step => form.trigger(FIELDS[step.id as StepId])}
                onSubmit={form.handleSubmit(submit)}
                submitLabel='Create'
                submitting={submitting}
                footer={<ErrorNotice error={form.formState.errors.root?.message ?? null} />}
                renderStep={step => {
                    switch (step.id as StepId) {
                        case 'details':
                            return (
                                <>
                                    <Form.Field control={form.control} name='name' render={({ field }) => (
                                        <Form.Item>
                                            <Form.Label>Name</Form.Label>
                                            <Form.Control>
                                                <Input {...field} autoFocus placeholder='Production database' />
                                            </Form.Control>
                                            <Form.Message />
                                        </Form.Item>
                                    )} />

                                    <Form.Field control={form.control} name='parentRid' render={({ field }) => (
                                        <Form.Item>
                                            <Form.Label>Location</Form.Label>
                                            <Form.Control>
                                                <ResourceInput
                                                    value={(field.value as Library.Resource.Rid | undefined) ?? null}
                                                    onChange={location => field.onChange(location.rid)}
                                                    accept={['project', 'folder']}
                                                    placeholder='Choose a project or folder…'
                                                />
                                            </Form.Control>
                                            <Form.Message />
                                        </Form.Item>
                                    )} />
                                </>
                            )

                        case 'connection':
                            return (
                                <Form.Field control={form.control} name='values' render={({ field }) => (
                                    <JSONFieldSchemaRenderer
                                        key={template.id}
                                        schema={template.fieldsSchema}
                                        value={field.value}
                                        onChange={field.onChange}
                                    />
                                )} />
                            )
                    }
                }}
            />
        </Form.Root>
    )
}
