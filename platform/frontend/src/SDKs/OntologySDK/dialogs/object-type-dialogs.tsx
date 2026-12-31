import { useForm, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Form } from '@quarry/standard-ui/foundations/form'
import { HelpTip } from '@quarry/standard-ui/foundations/helpTip'
import { Input } from '@quarry/standard-ui/foundations/input'
import { NonIdealState } from '@quarry/standard-ui/foundations/nonIdealState'
import { Select } from '@quarry/standard-ui/foundations/select'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Textarea } from '@quarry/standard-ui/foundations/textarea'
import { Dataset, Library, Ontology } from '@quarry/shared/domain'
import { errorMessage } from '@/SDKs/api'
import { DatasetsSDK } from '@/SDKs/DatasetsSDK/sdk'
import { ResourceInput } from '@/SDKs/LibrarySDK/ui/ResourceInput'
import { ErrorNotice } from '@/components/ErrorNotice'
import { DEFAULT_OBJECT_TYPE_UI } from '../ui/OntologyIcons'
import { PropertiesFields, getPropertyDefinition } from '../ui/properties/form'
import { PropertyRoleFields } from '../ui/properties/PropertyRoleFields'
import { useProperties } from '../ui/properties/useProperties'
import { PropertyTypeIcon } from '../ui/PropertyTypeIcon'
import { ObjectTypeUiPicker } from '../ui/ObjectTypeUiPicker'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { OntologySDK } from '../sdk'

// The create request, with the form's messages: properties are rows, in order, until they're submitted.
const Schema = Ontology.API.ObjectType.Create.Request
    .extend({
        backingDatasetRid: z.string({ error: 'Choose a dataset' }).pipe(Dataset.Rid),
        parentRid:         z.string({ error: 'Choose a project or folder' }).pipe(Library.Resource.Rid),
        name:              z.string().trim().min(1, 'Give it a name').pipe(Library.Resource.Name),
        pluralDisplayName: z.string().trim().min(1, 'Give it a plural name'),
        apiName:           z.string().trim().min(1, 'Give it an API name').pipe(Ontology.ObjectType.ApiName),
        description:       z.string().trim().transform(value => value || null),
        ...PropertiesFields,
    })
    .transform((values, context) => ({
        ...values,
        ...getPropertyDefinition(values, context),
    }))

type FormInput  = z.input<typeof Schema>
type FormOutput = z.output<typeof Schema>

const STEPS = [
    { id: 'datasource', title: 'Datasource',    description: 'The dataset it’s built from: each row becomes one object.' },
    { id: 'metadata',   title: 'Metadata',      description: 'Its name: what people see, and what code calls it.' },
    { id: 'properties', title: 'Properties',    description: 'The columns that become its properties: the facts shown on each object.' },
    { id: 'location',   title: 'Save location', description: 'Where it’s kept in the Library.' },
] as const

type StepId = (typeof STEPS)[number]['id']

/** What each step asks for — validated before Next leaves it. */
const FIELDS: Record<StepId, (keyof FormInput)[]> = {
    datasource: ['backingDatasetRid'],
    metadata:   ['ui', 'name', 'pluralDisplayName', 'apiName', 'description'],
    properties: ['properties', 'primaryKey', 'titleProperty'],
    location:   ['parentRid'],
}

/** The plural suggested for a name, until the user writes their own: Entity → Entities, Address → Addresses. */
/** A dataset's name as one object's: `offshore_entities` → "Offshore Entity". */
function getSuggestedName(datasetName: string): string {
    const words = Ontology.Naming.getDisplayName(datasetName).split(' ')
    const last = words.pop() ?? ''

    return [...words, getSingular(last)].join(' ')
}

function getSingular(word: string): string {
    if (/[^aeiou]ies$/i.test(word))
        return `${word.slice(0, -3)}y`

    if (/(ss|x|z|ch|sh)es$/i.test(word))
        return word.slice(0, -2)

    if (/[^s]s$/i.test(word))
        return word.slice(0, -1)

    return word
}

function getSuggestedPlural(name: string): string {
    if (!name)
        return ''

    if (/[^aeiou]y$/i.test(name))
        return `${name.slice(0, -1)}ies`

    if (/(s|x|z|ch|sh)$/i.test(name))
        return `${name}es`

    return `${name}s`
}

interface Props {
    /** Where it goes, if known (the Library folder it was started from); otherwise its dataset's folder. */
    parentRid?: Library.Resource.Rid
    dialog:     DialogSDK.TemplateProps
}

/** A new object type: its backing dataset, what it's called, and the columns it maps. */
export function openCreateObjectTypeDialog(args: { parentRid?: Library.Resource.Rid } = {}) {
    DialogSDK.actions.push('create-object-type', dialog => (
        <ObjectTypeWizard parentRid={args.parentRid} dialog={dialog} />
    ))
}

function ObjectTypeWizard({ parentRid, dialog }: Props) {
    const form = useForm<FormInput, unknown, FormOutput>({
        resolver:      zodResolver(Schema),
        // Steps check themselves with trigger(), never a submit: re-check each field as it changes, so a fixed error clears.
        mode:          'onChange',
        defaultValues: {
            parentRid,
            name:              '',
            pluralDisplayName: '',
            apiName:           '',
            description:       '',
            ui:                DEFAULT_OBJECT_TYPE_UI,
            primaryKey:        '',
            titleProperty:     '',
            properties:        [],
        },
    })

    const submitting = form.formState.isSubmitting

    // Another dataset: its own columns, checked when Next leaves this step. Placed beside it unless placed already.
    function selectDataset(dataset: Library.Resource.Base) {
        form.setValue('backingDatasetRid', dataset.rid, { shouldValidate: true })
        // Emptied, not yet filled: set without the list's own replace, which validates, so there's nothing to complain
        // about until Next leaves the properties step.
        form.setValue('properties', [])
        form.setValue('primaryKey', '')
        form.setValue('titleProperty', '')
        form.clearErrors(['properties', 'primaryKey', 'titleProperty'])

        if (!form.getValues('parentRid') && dataset.parentRid)
            form.setValue('parentRid', dataset.parentRid)

        // Named after its dataset until the user names it; the plural and the API name follow.
        if (!form.getValues('name'))
            rename(getSuggestedName(dataset.name))
    }

    /** Its columns, as the properties to start from — or why it has none. Kept when coming back to the same dataset. */
    async function readDataset(): Promise<boolean> {
        const datasetRid = form.getValues('backingDatasetRid') as Dataset.Rid

        try {
            const { version } = await DatasetsSDK.fetch(DatasetsSDK.query.dataset.getVersion(datasetRid))

            if (!version.schema) {
                form.setError('backingDatasetRid', { message: 'This dataset has no columns: it has no data yet, or holds raw files.' })

                return false
            }

            return true
        }
        catch (error) {
            form.setError('backingDatasetRid', { message: errorMessage(error) })

            return false
        }
    }

    async function leaveStep(step: DialogSDK.WizardTemplate.Step): Promise<boolean> {
        const id = step.id as StepId

        // No properties: the key and title can't be chosen yet, so only the list is wrong.
        const fields = id === 'properties' && form.getValues('properties').length === 0 ? ['properties' as const] : FIELDS[id]

        if (!await form.trigger(fields))
            return false

        if (id === 'datasource')
            return readDataset()

        return true
    }

    // The plural and the API name follow the name while they're still what it suggested.
    function rename(name: string) {
        const previous = form.getValues('name') ?? ''

        // Validated as they change: an error from an earlier Next clears as soon as it's fixed.
        form.setValue('name', name, { shouldDirty: true, shouldValidate: true })

        if (form.getValues('pluralDisplayName') === getSuggestedPlural(previous))
            form.setValue('pluralDisplayName', getSuggestedPlural(name), { shouldValidate: true })

        if (form.getValues('apiName') === Ontology.Naming.getPascalCase(previous))
            form.setValue('apiName', Ontology.Naming.getPascalCase(name), { shouldValidate: true })
    }

    async function submit(request: FormOutput) {
        try {
            const objectType = await OntologySDK.actions.objectType.create(request)

            NotificationSDK.toast.success(`Created object type ${objectType.name}`)
            DialogSDK.actions.pop(dialog.entry.dialogId)
        }
        catch (error) {
            form.setError('root', { message: errorMessage(error) })
        }
    }

    return (
        <Form.Root {...form}>
            <DialogSDK.WizardTemplate
                {...dialog}
                title='Create an object type'
                icon='cube'
                steps={STEPS}
                className='h-[min(680px,calc(100vh-64px))]'
                contentClassName='w-[720px]'
                onNext={leaveStep}
                onSubmit={form.handleSubmit(submit)}
                submitLabel='Create'
                submitting={submitting}
                footer={<ErrorNotice error={form.formState.errors.root?.message ?? null} />}
                renderStep={step => {
                    switch (step.id as StepId) {
                        case 'datasource':
                            return (
                                <Form.Field control={form.control} name='backingDatasetRid' render={({ field }) => (
                                    <Form.Item>
                                        <Form.Label help='The table this object type reads from. Each row becomes one object (one row per company makes one Company object), and the columns you keep become its properties. Pick one with a row per object and a column that tells rows apart.'>Backing dataset</Form.Label>
                                        <Form.Control>
                                            <ResourceInput
                                                value={(field.value as Library.Resource.Rid | undefined) ?? null}
                                                onChange={selectDataset}
                                                accept='dataset'
                                                placeholder='Choose a dataset…'
                                            />
                                        </Form.Control>
                                        <Form.Message />
                                    </Form.Item>
                                )} />
                            )

                        case 'metadata':
                            return <MetadataStep form={form} onRename={rename} />

                        case 'properties':
                            return (
                                <PropertiesStep datasetRid={form.getValues('backingDatasetRid') as Dataset.Rid} />
                            )

                        case 'location':
                            return (
                                <Form.Field control={form.control} name='parentRid' render={({ field }) => (
                                    <Form.Item>
                                        <Form.Label help='The project or folder in the Library where it’s kept, beside the data and types it belongs with.'>Location</Form.Label>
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
                            )
                    }
                }}
            />
        </Form.Root>
    )
}

type ObjectTypeForm = UseFormReturn<FormInput, unknown, FormOutput>

interface MetadataStepProps {
    form:     ObjectTypeForm
    onRename: (name: string) => void
}

/** Its icon, names and description. */
function MetadataStep({ form, onRename }: MetadataStepProps) {
    return (
        <>
            <div className='grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] items-start gap-3'>
                <Form.Field control={form.control} name='ui' render={({ field }) => (
                    <Form.Item>
                        <Form.Label>Icon</Form.Label>
                        <ObjectTypeUiPicker value={field.value} onChange={field.onChange} />
                    </Form.Item>
                )} />

                <Form.Field control={form.control} name='name' render={({ field }) => (
                    <Form.Item>
                        <Form.Label help='What people see in menus, tables and on each object’s page. Singular: “Company”.'>Name</Form.Label>
                        <Form.Control>
                            <Input
                                {...field}
                                onChange={event => onRename(event.target.value)}
                                autoFocus
                            />
                        </Form.Control>
                        <Form.Message />
                    </Form.Item>
                )} />

                <Form.Field control={form.control} name='pluralDisplayName' render={({ field }) => (
                    <Form.Item>
                        <Form.Label help='Used where there are several: “12 Companies”.'>Plural name</Form.Label>
                        <Form.Control>
                            <Input {...field} />
                        </Form.Control>
                        <Form.Message />
                    </Form.Item>
                )} />
            </div>

            <Form.Field control={form.control} name='apiName' render={({ field }) => (
                <Form.Item>
                    <Form.Label help='How code refers to it, in functions, actions and the API: OffshoreEntity. Letters and digits starting with a capital, unique in the ontology. Changing it later breaks the code that uses it.'>API name</Form.Label>
                    <Form.Control>
                        <Input {...field} />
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
}

interface PropertiesStepProps {
    datasetRid: Dataset.Rid
}

function PropertiesStep({ datasetRid }: PropertiesStepProps) {

    const {
        form,
        properties,
        columns,
        rows,
        versionRequest,
        unmapped,
        selectColumn,
        addAllColumns,
        addProperty,
    } = useProperties(datasetRid)

    if (versionRequest.isPending)
        return <PropertiesSkeleton />

    if (versionRequest.error)
        return <ErrorNotice error={versionRequest.error} />

    const propertiesError = form.formState.errors.properties?.root?.message ?? form.formState.errors.properties?.message

    // The list's own error, as a field's: in red under its buttons, not a banner over the step.
    const propertiesErrorLine = propertiesError && <p role='alert' className='type-secondary text-destructive'>{propertiesError}</p>

    // Real buttons, the same in the empty state and under the list.
    const addButtons = (
        <div className='flex items-center gap-2'>
            <Button type='button' icon='plus' onClick={addProperty}>
                Add property
            </Button>
            <Button
                type='button'
                icon='add-column-right'
                disabled={!unmapped.length}
                onClick={addAllColumns}
            >
                Add all columns
            </Button>
        </div>
    )

    return (
        <>
            {/* In the dialog's one scroll area, with everything else: no scrolling box of its own. Grows to fill the step while empty. */}
            <section className='flex flex-1 flex-col'>
                {rows.length > 0 && (
                    <div className='grid shrink-0 grid-cols-[minmax(0,1fr)_2.5rem_minmax(0,1fr)_minmax(0,1fr)_2rem] gap-2 pb-1 text-xs text-muted-foreground'>
                        <span>Column</span>
                        <span className='flex items-center gap-1'>
                            Type
                            <HelpTip label='About property types'>What kind of value it holds, read from the column: text, a whole number, a decimal, a date…</HelpTip>
                        </span>
                        <span>Name</span>
                        <span>API name</span>
                    </div>
                )}

                <div className='flex flex-col'>
                    {properties.fields.map((property, index) => (
                        <div
                            key={property.id}
                            className='grid grid-cols-[minmax(0,1fr)_2.5rem_minmax(0,1fr)_minmax(0,1fr)_2rem] items-start gap-2 py-1'
                        >
                            <Form.Field control={form.control} name={`properties.${index}.column`} render={({ field }) => (
                                <Form.Item>
                                    <Select.Root value={field.value} onValueChange={column => selectColumn(index, column)}>
                                        <Form.Control>
                                            <Select.Trigger size='sm'>
                                                <Select.Value placeholder='Column…' />
                                            </Select.Trigger>
                                        </Form.Control>
                                        <Select.Content>
                                            {Object.keys(columns).map(column => (
                                                <Select.Item key={column} value={column}>{column}</Select.Item>
                                            ))}
                                        </Select.Content>
                                    </Select.Root>
                                    <Form.Message />
                                </Form.Item>
                            )} />

                            <span className='flex h-7 items-center'>
                                {rows[index] && <PropertyTypeIcon type={rows[index].type} />}
                            </span>

                            <Form.Field control={form.control} name={`properties.${index}.displayName`} render={({ field }) => (
                                <Form.Item>
                                    <Form.Control>
                                        <Input size='sm' {...field} />
                                    </Form.Control>
                                    <Form.Message />
                                </Form.Item>
                            )} />

                            <Form.Field control={form.control} name={`properties.${index}.apiName`} render={({ field }) => (
                                <Form.Item>
                                    <Form.Control>
                                        <Input size='sm' {...field} />
                                    </Form.Control>
                                    <Form.Message />
                                </Form.Item>
                            )} />

                            <Button
                                type='button'
                                variant='minimal'
                                intent='danger'
                                icon='remove'
                                aria-label='Remove property'
                                onClick={() => properties.remove(index)}
                            />
                        </div>
                    ))}
                </div>

                {rows.length === 0
                    // Nothing to show yet: what goes here, and the two ways to fill it.
                    ? (
                        // One quiet line and the actions: the step's description above already says what goes here.
                        <NonIdealState
                            icon='properties'
                            iconSize={28}
                            description='No properties yet'
                            action={(
                                <div className='flex flex-col items-center gap-2'>
                                    {addButtons}
                                    {propertiesErrorLine}
                                </div>
                            )}
                            className='min-h-0 flex-1 py-6'
                        />
                    )
                    : (
                        <div className='mt-2 flex shrink-0 flex-col gap-1'>
                            {addButtons}
                            {propertiesErrorLine}
                        </div>
                    )}
            </section>

            <PropertyRoleFields />
        </>
    )
}

// Rows the skeleton draws while the dataset's columns load.
const SKELETON_ROWS = [0, 1, 2, 3]

function PropertiesSkeleton() {
    return (
        <div className='flex flex-col gap-2' role='status' aria-label='Loading'>
            {SKELETON_ROWS.map(row => <Skeleton key={row} className='h-7 w-full' />)}
        </div>
    )
}

/** The Library's trash dialog, trashing through Ontology so its lists drop it. */
export function openTrashObjectTypeDialog(objectType: Ontology.ObjectType.Meta) {
    LibrarySDK.dialogs.resource.openTrash(objectType, () => OntologySDK.actions.objectType.trash(objectType))
}
