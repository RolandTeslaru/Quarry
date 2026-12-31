import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useNavigate } from '@tanstack/react-router'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { Textarea } from '@quarry/standard-ui/foundations/textarea'
import { Icon, isBrandIconName } from '@quarry/standard-ui/icons'
import { DataConnection, Keychain, Library } from '@quarry/shared/domain'
import { errorMessage } from '@/SDKs/api'
import { CredentialSelector } from '@/SDKs/KeychainSDK/ui/CredentialSelector'
import { ResourceInput } from '@/SDKs/LibrarySDK/ui/ResourceInput'
import { ErrorNotice } from '@/components/ErrorNotice'
import { GalleryDialog } from '@/components/GalleryDialog'
import { JSONFieldSchemaRenderer, defaults, type Schema } from '@/components/JSONFieldSchemaRenderer'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { ResourceIcon } from '@/components/ResourceIcon'
import { DataConnectionSDK } from '../sdk'

/**
 * The create request, with the form's messages — and the credential required
 * exactly when the source type logs in with one (its definition says).
 */
const schemaFor = (definition: DataConnection.Source.Definition) => DataConnection.API.Source.Create.Request
    .extend({
        name:            z.string().trim().min(1, 'Name the source').pipe(Library.Resource.Name),
        parentRid:       z.string({ error: 'Choose a project or folder' }).pipe(Library.Resource.Rid),
        description:     z.string().trim().transform(value => value || null),
        credentialRid:   z.string().transform(value => value || null).pipe(Keychain.Credential.Rid.nullable()),
        outputFolderRid: Library.Resource.Rid.nullable(),
    })
    .superRefine((values, context) => {
        if (definition.credentialTemplateId && !values.credentialRid)
            context.addIssue({ code: 'custom', path: ['credentialRid'], message: 'Choose a credential' })
    })

type FormInput  = z.input<ReturnType<typeof schemaFor>>
type FormOutput = z.output<ReturnType<typeof schemaFor>>

type StepId = 'details' | 'connection' | 'credential' | 'output'

const STEP: Record<StepId, DialogSDK.WizardTemplate.Step> = {
    details:    { id: 'details',    title: 'Details',     description: 'Its name, where it lives in the Library, and what it’s for.' },
    connection: { id: 'connection', title: 'Connection',  description: 'How to reach it.' },
    credential: { id: 'credential', title: 'Credential',  description: 'The login it connects with, from Keychain.' },
    output:     { id: 'output',     title: 'Output',      description: 'Where its syncs write their datasets, unless a sync says otherwise.' },
}

/** What each step asks for — validated before Next leaves it. */
const FIELDS: Record<StepId, (keyof FormInput)[]> = {
    details:    ['name', 'parentRid', 'description'],
    connection: ['config'],
    credential: ['credentialRid'],
    output:     ['outputFolderRid'],
}

const GALLERY_DIALOG_ID = 'source-gallery'

/** Connect a new source: first which kind, from every source type; then that kind's wizard, over it. */
export function openSourceGalleryDialog(args: { parentRid?: Library.Resource.Rid } = {}) {
    DialogSDK.actions.push(GALLERY_DIALOG_ID, dialog => (
        <SourceGallery parentRid={args.parentRid} dialog={dialog} />
    ))
}

interface CreateArgs {
    definition: DataConnection.Source.Definition
    /** Where it goes, if known (the Library folder it was started from); chosen in the wizard otherwise. */
    parentRid?: Library.Resource.Rid
    /** After it's created, before the new source opens: the gallery closes itself here. */
    onCreated?: () => void
}

/** A new source of one type: its details, connection, credential and output. Opens it when it's created. */
export function openCreateSourceDialog(args: CreateArgs) {
    DialogSDK.actions.push('create-source', dialog => (
        <SourceWizard {...args} dialog={dialog} />
    ))
}

interface GalleryProps {
    parentRid?: Library.Resource.Rid
    dialog:     DialogSDK.TemplateProps
}

/** Every source type as a card, searchable; picking one opens its wizard. */
function SourceGallery({ parentRid, dialog }: GalleryProps) {
    const [definitions, [definitionsRequest]] = DataConnectionSDK.useWith(
        state => state.definitions,
        query => [query.source.listDefinitions],
    )

    const items = Object.values(definitions).map(definition => ({
        id:          definition.id,
        title:       definition.displayName,
        description: definition.description,
        icon:        <SourceTypeIcon definition={definition} />,
    }))

    function pick(id: DataConnection.Source.DefinitionId) {
        openCreateSourceDialog({
            definition: definitions[id],
            parentRid,
            onCreated:  () => DialogSDK.actions.pop(dialog.entry.dialogId),
        })
    }

    return (
        <GalleryDialog
            dialog={dialog}
            title='Connect a source'
            description='Choose the kind of system to sync data from.'
            noun='source type'
            items={items}
            request={definitionsRequest}
            onPick={pick}
        />
    )
}

/** Its brand logo; the source icon for a system that has none yet. */
function SourceTypeIcon({ definition }: { definition: DataConnection.Source.Definition }) {
    return isBrandIconName(definition.icon)
        ? <Icon name={definition.icon} size={32} />
        : <ResourceIcon type='source' size='sm' />
}

interface WizardProps extends CreateArgs {
    dialog: DialogSDK.TemplateProps
}

function SourceWizard({ definition, parentRid, onCreated, dialog }: WizardProps) {
    const navigate = useNavigate()

    const form = useForm<FormInput, unknown, FormOutput>({
        resolver:      zodResolver(schemaFor(definition)),
        defaultValues: {
            definitionId:    definition.id,
            name:            '',
            parentRid,
            description:     '',
            config:          defaults(definition.configSchema),
            credentialRid:   '',
            outputFolderRid: null,
        },
    })

    const submitting = form.formState.isSubmitting

    // Only the steps its type has: connection fields if its Config has any (Postgres's are all in
    // its credential), a credential if it logs in with one.
    const hasConnectionFields = hasFields(definition.configSchema as Schema)

    const steps = [
        STEP.details,
        ...(hasConnectionFields ? [STEP.connection] : []),
        ...(definition.credentialTemplateId ? [STEP.credential] : []),
        STEP.output,
    ]

    async function submit(values: FormOutput) {
        try {
            const source = await DataConnectionSDK.actions.source.create(values)

            NotificationSDK.toast.success(`Created source ${source.name}`)
            DialogSDK.actions.pop(dialog.entry.dialogId)
            onCreated?.()

            await navigate(resourceRoute('source', source.rid))
        }
        catch (error) {
            form.setError('root', { message: errorMessage(error) })
        }
    }

    return (
        <Form.Root {...form}>
            <DialogSDK.WizardTemplate
                {...dialog}
                title={`Connect ${definition.displayName}`}
                icon={isBrandIconName(definition.icon) ? definition.icon : undefined}
                steps={steps}
                onNext={step => form.trigger(FIELDS[step.id as StepId])}
                onSubmit={form.handleSubmit(submit)}
                submitLabel='Connect source'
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

                                    <Form.Field control={form.control} name='description' render={({ field }) => (
                                        <Form.Item>
                                            <Form.Label>Description</Form.Label>
                                            <Form.Control>
                                                <Textarea {...field} value={field.value ?? ''} placeholder='Optional' />
                                            </Form.Control>
                                            <Form.Message />
                                        </Form.Item>
                                    )} />
                                </>
                            )

                        case 'connection':
                            return (
                                <Form.Field control={form.control} name='config' render={({ field }) => (
                                    <JSONFieldSchemaRenderer
                                        key={definition.id}
                                        schema={definition.configSchema}
                                        value={field.value}
                                        onChange={field.onChange}
                                    />
                                )} />
                            )

                        case 'credential':
                            return definition.credentialTemplateId && (
                                <CredentialStep templateId={definition.credentialTemplateId} />
                            )

                        case 'output':
                            return (
                                <Form.Field control={form.control} name='outputFolderRid' render={({ field }) => (
                                    <Form.Item>
                                        <Form.Label>Output folder</Form.Label>
                                        <Form.Description>Optional. Without one, its syncs write next to the source.</Form.Description>
                                        <Form.Control>
                                            <ResourceInput
                                                value={(field.value as Library.Resource.Rid | null | undefined) ?? null}
                                                onChange={folder => field.onChange(folder.rid)}
                                                accept={['project', 'folder']}
                                                placeholder='Same folder as the source'
                                            />
                                        </Form.Control>
                                        <Form.Message />
                                    </Form.Item>
                                )} />
                            )
                    }
                }}
            />
        </Form.Root>
    )
}

/** A credential of the source type's template, from Keychain. */
function CredentialStep({ templateId }: { templateId: Keychain.Credential.Template.Id }) {
    return (
        <Form.Field name='credentialRid' render={({ field }) => (
            <Form.Item>
                <Form.Label>Credential</Form.Label>
                <Form.Control>
                    <CredentialSelector
                        templateId={templateId}
                        value={field.value || null}
                        onValueChange={field.onChange}
                    />
                </Form.Control>
                <Form.Message />
            </Form.Item>
        )} />
    )
}

/** Whether a JSON Schema form has anything to fill in: properties of its own, or variants to choose between. */
function hasFields(schema: Schema): boolean {
    return Object.keys(schema.properties ?? {}).length > 0 || (schema.oneOf?.length ?? 0) > 0 || (schema.anyOf?.length ?? 0) > 0
}
