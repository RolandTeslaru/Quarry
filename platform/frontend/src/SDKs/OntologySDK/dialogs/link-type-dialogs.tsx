import { useForm, type FieldPath, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { HelpTip } from '@quarry/standard-ui/foundations/helpTip'
import { LazyTooltip } from '@quarry/standard-ui/foundations/LazyTooltip'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@quarry/standard-ui/foundations/input-group'
import { Select } from '@quarry/standard-ui/foundations/select'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import { Dataset, Library, Ontology } from '@quarry/shared/domain'
import { errorMessage } from '@/SDKs/api'
import { DatasetsSDK } from '@/SDKs/DatasetsSDK/sdk'
import { ResourceInput } from '@/SDKs/LibrarySDK/ui/ResourceInput'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ObjectTypeIcon } from '../ui/OntologyIcons'
import { ChoiceList } from '../ui/ChoiceList'
import { ObjectTypePicker } from '../ui/ObjectTypePicker'
import { PropertyTypeIcon } from '../ui/PropertyTypeIcon'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { OntologySDK } from '../sdk'

type Kind = Ontology.LinkType.Backing['kind']

type SideKey = Ontology.LinkType.SideKey

const SIDE_KEYS = Ontology.LinkType.SideKey.options

const Side = Ontology.LinkType.Side.Schema.extend({
    objectTypeRid: z.string({ error: 'Choose an object type' }).pipe(Ontology.ObjectType.Rid),
    displayName:   z.string().trim().min(1, 'Give it a name'),
    apiName:       z.string().trim().min(1, 'Give it an API name').pipe(Ontology.LinkType.ApiName),
})

// The backings, with the form's messages: what isn't chosen yet is empty.
const Backing = z.discriminatedUnion('kind', [
    Ontology.LinkType.Backing.ForeignKey.extend({
        foreignKey: z.object({
            side:     Ontology.LinkType.SideKey,
            property: z.string().min(1, 'Choose the property holding the key').pipe(Ontology.Property.ApiName),
        }),
    }),
    Ontology.LinkType.Backing.JoinDataset.extend({
        datasetRid: z.string().min(1, 'Choose the join dataset').pipe(Dataset.Rid),
        columns:    z.object({
            from: z.string().min(1, 'Choose a column'),
            to:   z.string().min(1, 'Choose a column'),
        }),
    }),
    Ontology.LinkType.Backing.IntermediaryObject.extend({
        objectTypeRid: z.string().min(1, 'Choose the object type').pipe(Ontology.ObjectType.Rid),
        foreignKeys:   z.object({
            from: z.string().min(1, 'Choose a property').pipe(Ontology.Property.ApiName),
            to:   z.string().min(1, 'Choose a property').pipe(Ontology.Property.ApiName),
        }),
    }),
])

// The create request, with the form's messages. Unnamed, it's named after its object types.
const Schema = Ontology.API.LinkType.Create.Request.extend({
    parentRid: z.string({ error: 'Choose a project or folder' }).pipe(Library.Resource.Rid),
    sides:     z.object({
        from: Side,
        to:   Side,
    }),
    backing:   Backing,
})

type FormInput  = z.input<typeof Schema>
type FormOutput = z.output<typeof Schema>

type LinkTypeForm = UseFormReturn<FormInput, unknown, FormOutput>

/** Each backing as it starts, nothing chosen: the foreign key on the from side. */
const EMPTY_BACKINGS: Record<Kind, FormInput['backing']> = {
    'foreign-key': {
        kind:       'foreign-key',
        foreignKey: { side: 'from', property: '' },
    },
    'dataset': {
        kind:       'dataset',
        datasetRid: '',
        columns:    { from: '', to: '' },
    },
    'object': {
        kind:          'object',
        objectTypeRid: '',
        foreignKeys:   { from: '', to: '' },
    },
}

const KINDS: Record<Kind, { icon: IconName; title: string; description: string }> = {
    'foreign-key': {
        icon:        'key',
        title:       'Foreign key',
        description: 'Each object of one type holds the key of one object of the other: every officer has its company’s ID. Each links to one; the other side, to one or many.',
    },
    'dataset': {
        icon:        'th',
        title:       'Join dataset',
        description: 'A dataset lists the linked pairs, a row each: which officers sit on which boards. Both sides link to many.',
    },
    'object': {
        icon:        'cube',
        title:       'Intermediary object type',
        description: 'Objects in between, each joining one of each side and holding facts of its own: a role, with its title and dates. Both sides link to many.',
    },
}

const STEPS = [
    { id: 'kind',      title: 'Relationship type', description: 'How Quarry finds which objects belong together.' },
    { id: 'resources', title: 'Link resources',    description: 'The two object types to link, and what joins their objects.' },
    { id: 'names',     title: 'Link type names',   description: 'What each side calls the other: on each object’s page, and in code.' },
    { id: 'location',  title: 'Save location',     description: 'Where it’s kept in the Library.' },
] as const

type StepId = (typeof STEPS)[number]['id']

/** What each step asks for — validated before Next leaves it. The resources step's depends on what's chosen. */
const FIELDS: Record<Exclude<StepId, 'resources'>, FieldPath<FormInput>[]> = {
    kind:     ['backing.kind'],
    names:    ['sides'],
    location: ['parentRid'],
}

// The resources step's fields that can be filled now: a key isn't asked for before what it's chosen from.
function getResourceFields(sides: FormInput['sides'], backing: FormInput['backing']): FieldPath<FormInput>[] {
    const fields: FieldPath<FormInput>[] = ['sides.from.objectTypeRid', 'sides.to.objectTypeRid']

    switch (backing.kind) {
        case 'foreign-key':
            if (sides[backing.foreignKey.side].objectTypeRid)
                fields.push('backing.foreignKey.property')

            break

        case 'dataset':
            fields.push('backing.datasetRid')

            if (backing.datasetRid)
                fields.push('backing.columns')

            break

        case 'object':
            fields.push('backing.objectTypeRid')

            if (backing.objectTypeRid)
                fields.push('backing.foreignKeys')

            break
    }

    return fields
}

interface Props {
    /** Where it goes, if known; otherwise beside its first object type. */
    parentRid?: Library.Resource.Rid
    dialog:     DialogSDK.TemplateProps
}

/** A new link type between two object types: how they're joined, and what each side calls the other. */
export function openCreateLinkTypeDialog(args: { parentRid?: Library.Resource.Rid } = {}) {
    DialogSDK.actions.push('create-link-type', dialog => (
        <LinkTypeWizard parentRid={args.parentRid} dialog={dialog} />
    ))
}

// What each side of the resources step is, for a newcomer.
const FROM_HELP = 'The object type the link starts at: the officer in “an officer runs a company”. It can still be followed both ways.'
const TO_HELP   = 'The object type the link points to: the company in “an officer runs a company”.'

/** The object types chosen so far: both sides', and the intermediary's when one backs the link. */
function getChosenRids(sides: FormInput['sides'], backing: FormInput['backing']): Ontology.ObjectType.Rid[] {
    const rids: Ontology.ObjectType.Rid[] = []

    for (const side of SIDE_KEYS)
        if (sides[side].objectTypeRid)
            rids.push(sides[side].objectTypeRid as Ontology.ObjectType.Rid)

    if (backing.kind === 'object' && backing.objectTypeRid)
        rids.push(backing.objectTypeRid as Ontology.ObjectType.Rid)

    return rids
}

/** The wizard from the first frame: the pickers load the object types to choose from, a page at a time. */
function LinkTypeWizard({ parentRid, dialog }: Props) {
    const form = useForm<FormInput, unknown, FormOutput>({
        resolver:      zodResolver(Schema),
        // Steps check themselves with trigger(), never a submit: re-check each field as it changes, so a fixed error clears.
        mode:          'onChange',
        defaultValues: {
            parentRid,
            sides: {
                from: { displayName: '', apiName: '', cardinality: 'one' },
                to:   { displayName: '', apiName: '', cardinality: 'many' },
            },
            backing: EMPTY_BACKINGS['foreign-key'],
        },
    })

    // Read here so the names' dirty state is kept: a name the user typed isn't replaced by a suggestion.
    const { dirtyFields } = form.formState
    const submitting = form.formState.isSubmitting

    // Only the chosen ones, in full: the sides' and the intermediary's properties are what the keys are chosen from.
    const chosenRids = getChosenRids(form.watch('sides'), form.watch('backing'))

    const [, chosenRequests] = OntologySDK.useWith(
        () => null,
        query => chosenRids.map(rid => query.objectType(rid)),
    )

    const objectTypes: Record<Ontology.ObjectType.Rid, Ontology.ObjectType> = {}

    for (const request of chosenRequests)
        if (request.data)
            objectTypes[request.data.rid] = request.data

    // A foreign key's side leads to one object; the other to many, unless it's made one-to-one. Both many otherwise.
    function setCardinalities(backing: FormInput['backing']) {
        if (backing.kind === 'foreign-key') {
            form.setValue(`sides.${backing.foreignKey.side}.cardinality`, 'one')
            form.setValue(`sides.${Ontology.LinkType.getOtherSide(backing.foreignKey.side)}.cardinality`, 'many')

            return
        }

        form.setValue('sides.from.cardinality', 'many')
        form.setValue('sides.to.cardinality', 'many')
    }

    // A backing starts over: what it asks for is checked as it's filled in, or on Next.
    function selectBacking(backing: FormInput['backing']) {
        form.setValue('backing', backing)
        form.clearErrors('backing')
        setCardinalities(backing)
    }

    // Each side's names after the other side's object type — singular or plural by what it leads to — unless typed.
    function suggestNames(objectTypes: Record<Ontology.ObjectType.Rid, Ontology.ObjectType>) {
        const sides = form.getValues('sides')

        for (const side of SIDE_KEYS) {
            const other = objectTypes[sides[Ontology.LinkType.getOtherSide(side)].objectTypeRid as Ontology.ObjectType.Rid]
            const displayName = sides[side].cardinality === 'one' ? other.name : other.pluralDisplayName

            if (!dirtyFields.sides?.[side]?.displayName)
                form.setValue(`sides.${side}.displayName`, displayName)

            if (!dirtyFields.sides?.[side]?.apiName)
                form.setValue(`sides.${side}.apiName`, Ontology.Naming.getCamelCase(displayName))
        }
    }

    async function leaveStep(step: DialogSDK.WizardTemplate.Step): Promise<boolean> {
        const id = step.id as StepId
        const fields = id === 'resources' ? getResourceFields(form.getValues('sides'), form.getValues('backing')) : FIELDS[id]

        if (!await form.trigger(fields))
            return false

        if (id === 'resources')
            suggestNames(await fetchSides())

        return true
    }

    // Both sides' object types, whole: read again on leaving the step, so the names follow what's chosen now.
    async function fetchSides() {
        const sides = form.getValues('sides')
        const chosen: Record<Ontology.ObjectType.Rid, Ontology.ObjectType> = {}

        for (const side of SIDE_KEYS) {
            const objectType = await OntologySDK.fetch(OntologySDK.query.objectType(sides[side].objectTypeRid as Ontology.ObjectType.Rid))

            chosen[objectType.rid] = objectType
        }

        return chosen
    }

    async function submit(request: FormOutput) {
        try {
            const linkType = await OntologySDK.actions.linkType.create(request)

            NotificationSDK.toast.success(`Created link type ${linkType.name}`)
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
                title='Create a link type'
                icon='link'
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
                        case 'kind':
                            return <KindStep form={form} onSelect={kind => selectBacking(EMPTY_BACKINGS[kind])} />

                        case 'resources':
                            return <ResourcesStep form={form} objectTypes={objectTypes} onSelectBacking={selectBacking} />

                        case 'names':
                            return <NamesStep form={form} objectTypes={objectTypes} onCardinality={() => suggestNames(objectTypes)} />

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

interface KindStepProps {
    form:     LinkTypeForm
    onSelect: (kind: Kind) => void
}

/** The three ways to back a link: choosing one starts its backing over. */
function KindStep({ form, onSelect }: KindStepProps) {
    return <ChoiceList aria-label='Relationship type' value={form.watch('backing.kind')} choices={KINDS} onChange={onSelect} />
}

interface ResourcesStepProps {
    form:            LinkTypeForm
    objectTypes:     Record<Ontology.ObjectType.Rid, Ontology.ObjectType>
    onSelectBacking: (backing: FormInput['backing']) => void
}

/**
 * Side a on the left, side b on the right: each its object type, then what it holds — the foreign key, or its
 * primary key; its join dataset column; or its intermediary object type's property.
 */
function ResourcesStep({ form, objectTypes, onSelectBacking }: ResourcesStepProps) {
    const sides = form.watch('sides')
    const backing = form.watch('backing')

    const joinDatasetRid = backing.kind === 'dataset' && backing.datasetRid ? backing.datasetRid as Dataset.Rid : null

    const [, [versionRequest]] = DatasetsSDK.useWith(
        () => null,
        query => (joinDatasetRid ? [query.version(joinDatasetRid)] : []),
    )

    const getObjectType = (rid: string | undefined) => objectTypes[rid as Ontology.ObjectType.Rid] as Ontology.ObjectType | undefined

    /** The type of a side's primary key: what its foreign key, join column or intermediary property must hold. */
    function getKeyType(side: SideKey): Ontology.Property.Type | undefined {
        const objectType = getObjectType(sides[side].objectTypeRid)

        return objectType?.properties[objectType.primaryKey].type
    }

    /** The properties of an object type holding keys of this type, by API name; all of them if the type isn't known yet. */
    function getKeyProperties(objectType: Ontology.ObjectType | undefined, keyType: Ontology.Property.Type | undefined) {
        const properties: Record<Ontology.Property.ApiName, Ontology.Property> = {}

        if (!objectType)
            return properties

        for (const [apiName, property] of Object.entries(objectType.properties))
            if (!keyType || property.type === keyType)
                properties[apiName] = property

        return properties
    }

    // The first object type chosen also places the link type, unless it's placed already.
    async function selectObjectType(side: SideKey, rid: Ontology.ObjectType.Rid) {
        form.setValue(`sides.${side}.objectTypeRid`, rid, { shouldValidate: true })

        if (form.getValues('parentRid'))
            return

        const objectType = await OntologySDK.fetch(OntologySDK.query.objectType(rid))

        form.setValue('parentRid', objectType.parentRid)
    }

    function renderSide(side: SideKey) {
        const objectType = getObjectType(sides[side].objectTypeRid)
        const keyType = getKeyType(Ontology.LinkType.getOtherSide(side))
        const intermediary = backing.kind === 'object' ? getObjectType(backing.objectTypeRid) : undefined

        return (
            <div className='flex min-w-0 flex-col gap-2'>
                <Form.Field control={form.control} name={`sides.${side}.objectTypeRid`} render={({ field }) => (
                    <Form.Item>
                        <Form.Label help={side === 'from' ? FROM_HELP : TO_HELP}>{side === 'from' ? 'From' : 'To'}</Form.Label>
                        <Form.Control>
                            <ObjectTypePicker
                                value={field.value ?? ''}
                                onChange={rid => void selectObjectType(side, rid)}
                            />
                        </Form.Control>
                        <Form.Message />
                    </Form.Item>
                )} />

                {backing.kind === 'foreign-key' && backing.foreignKey.side === side && (
                    <Form.Field control={form.control} name='backing.foreignKey.property' render={({ field }) => (
                        <Form.Item>
                            <Form.Label help='A property of this object type holding the other type’s primary key: an officer’s company ID points to that company.'>Foreign key</Form.Label>
                            <PropertySelect
                                value={field.value}
                                properties={getKeyProperties(objectType, keyType)}
                                placeholder={objectType ? 'Property holding the key…' : 'Choose an object type first'}
                                disabled={!objectType}
                                onChange={field.onChange}
                            />
                            <Form.Message />
                        </Form.Item>
                    )} />
                )}

                {backing.kind === 'foreign-key' && backing.foreignKey.side !== side && (
                    <div className='grid gap-2'>
                        <span className='flex items-center gap-1'>
                            <span className='type-label'>Primary key</span>
                            <HelpTip label='About the primary key'>The linked type’s primary key: the foreign key’s values are matched against it.</HelpTip>
                        </span>
                        {/* Read-only: an input's box with a muted fill and no chevron. */}
                        <span className='flex h-8 items-center gap-2 rounded-md border border-input-border bg-muted/40 px-2.5 text-sm'>
                            {objectType && <PropertyTypeIcon type={objectType.properties[objectType.primaryKey].type} />}
                            {objectType ? objectType.properties[objectType.primaryKey].displayName : '—'}
                            <Icon name='key' size={12} className='ml-auto text-muted-foreground' />
                        </span>
                    </div>
                )}

                {backing.kind === 'dataset' && (
                    <Form.Field control={form.control} name={`backing.columns.${side}`} render={({ field }) => (
                        <Form.Item>
                            <Form.Label help='The join dataset’s column holding this side’s primary key. Each row of the dataset links one pair of objects.'>Join column</Form.Label>
                            <Select.Root value={field.value} onValueChange={field.onChange} disabled={!versionRequest?.data}>
                                <Form.Control>
                                    <Select.Trigger size='default'>
                                        <Select.Value placeholder={versionRequest?.data ? 'Column holding its key…' : 'Choose a dataset first'} />
                                    </Select.Trigger>
                                </Form.Control>
                                <Select.Content>
                                    {(versionRequest?.data?.version.schema?.columns ?? []).map(column => {
                                        const type = Ontology.Property.getTypeOf(column.type)

                                        return (
                                            <Select.Item key={column.name} value={column.name}>
                                                <span className='flex items-center gap-2'>
                                                    {type && <PropertyTypeIcon type={type} />}
                                                    {column.name}
                                                </span>
                                            </Select.Item>
                                        )
                                    })}
                                </Select.Content>
                            </Select.Root>
                            <Form.Message />
                        </Form.Item>
                    )} />
                )}

                {backing.kind === 'object' && (
                    <Form.Field control={form.control} name={`backing.foreignKeys.${side}`} render={({ field }) => (
                        <Form.Item>
                            <Form.Label help='The intermediary object type’s property holding this side’s primary key.'>Intermediary property</Form.Label>
                            <PropertySelect
                                value={field.value}
                                properties={getKeyProperties(intermediary, getKeyType(side))}
                                placeholder={intermediary ? 'Property holding its key…' : 'Choose the intermediary first'}
                                disabled={!intermediary}
                                onChange={field.onChange}
                            />
                            <Form.Message />
                        </Form.Item>
                    )} />
                )}
            </div>
        )
    }

    return (
        <>
            {backing.kind === 'dataset' && (
                <Form.Field control={form.control} name='backing.datasetRid' render={({ field }) => (
                    <Form.Item>
                        <Form.Label help='A dataset with a row per linked pair: one column for each side’s key.'>Join dataset</Form.Label>
                        <Form.Control>
                            <ResourceInput
                                value={(field.value as Library.Resource.Rid) || null}
                                onChange={dataset => onSelectBacking({ kind: 'dataset', datasetRid: dataset.rid, columns: { from: '', to: '' } })}
                                accept='dataset'
                                placeholder='Choose a dataset…'
                            />
                        </Form.Control>
                        <ErrorNotice error={versionRequest?.error ?? null} />
                        <Form.Message />
                    </Form.Item>
                )} />
            )}

            {backing.kind === 'object' && (
                <Form.Field control={form.control} name='backing.objectTypeRid' render={({ field }) => (
                    <Form.Item>
                        <Form.Label help='An object type between the two, with a property for each side’s key. Use one when a link has facts of its own, like a role and its dates.'>Intermediary object type</Form.Label>
                        <Form.Control>
                            <ObjectTypePicker
                                value={field.value}
                                onChange={rid => onSelectBacking({
                                    kind:          'object',
                                    objectTypeRid: rid,
                                    foreignKeys: {
                                        from: '',
                                        to:   '',
                                    },
                                })}
                            />
                        </Form.Control>
                        <Form.Message />
                    </Form.Item>
                )} />
            )}

            <div className='grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-3'>
                {renderSide('from')}

                <div className='flex h-full items-start pt-6'>
                    {backing.kind === 'foreign-key'
                        ? (
                            <LazyTooltip content='Move the foreign key to the other object type'>
                                <Button
                                    type='button'
                                    variant='outlined'
                                    icon='swap-horizontal'
                                    aria-label='Hold the foreign key on the other side'
                                    onClick={() => onSelectBacking({
                                        kind:       'foreign-key',
                                        foreignKey: { side: Ontology.LinkType.getOtherSide(backing.foreignKey.side), property: '' },
                                    })}
                                />
                            </LazyTooltip>
                        )
                        : <Icon name='arrows-horizontal' size={16} className='mt-2 text-muted-foreground' />}
                </div>

                {renderSide('to')}
            </div>
        </>
    )
}

interface NamesStepProps {
    form:          LinkTypeForm
    objectTypes:   Record<Ontology.ObjectType.Rid, Ontology.ObjectType>
    onCardinality: () => void
}

/** Each side read as a sentence — "Each Flight Alert has one Flight" — then its names. */
function NamesStep({ form, objectTypes, onCardinality }: NamesStepProps) {
    const sides = form.watch('sides')
    const backing = form.watch('backing')

    // Only a foreign key's other side can choose: one-to-many, or one-to-one.
    function isCardinalityFixed(side: SideKey): boolean {
        return backing.kind !== 'foreign-key' || backing.foreignKey.side === side
    }

    function changeCardinality(side: SideKey, cardinality: Ontology.LinkType.Side.Cardinality) {
        form.setValue(`sides.${side}.cardinality`, cardinality)
        onCardinality()
    }

    return (
        <>
            {SIDE_KEYS.map(side => {
                const from = objectTypes[sides[side].objectTypeRid as Ontology.ObjectType.Rid]
                const to = objectTypes[sides[Ontology.LinkType.getOtherSide(side)].objectTypeRid as Ontology.ObjectType.Rid]
                const cardinality = sides[side].cardinality

                return (
                    <section key={side} className='flex flex-col gap-3 rounded-lg border p-3'>
                        <p className='flex flex-wrap items-center gap-1.5 text-sm'>
                            Each
                            <ObjectTypeName objectType={from} />
                            has
                            {isCardinalityFixed(side)
                                ? <span className='font-semibold'>{cardinality}</span>
                                : (
                                    <Select.Root value={cardinality} onValueChange={value => changeCardinality(side, value as Ontology.LinkType.Side.Cardinality)}>
                                        <Select.Trigger size='sm' className='w-auto'>
                                            <Select.Value />
                                        </Select.Trigger>
                                        <Select.Content>
                                            <Select.Item value='one'>one</Select.Item>
                                            <Select.Item value='many'>many</Select.Item>
                                        </Select.Content>
                                    </Select.Root>
                                )}
                            <ObjectTypeName objectType={to} plural={cardinality === 'many'} />
                        </p>

                        {/* The API name gets the wider column: it carries the other side's name and the call around it. */}
                        <div className='grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3'>
                            <Form.Field control={form.control} name={`sides.${side}.displayName`} render={({ field }) => (
                                <Form.Item>
                                    <Form.Label help='What this side calls the linked objects, as shown on each object’s page: an officer’s “Company”.'>Name</Form.Label>
                                    <Form.Control>
                                        <Input {...field} />
                                    </Form.Control>
                                    <Form.Message />
                                </Form.Item>
                            )} />

                            <Form.Field control={form.control} name={`sides.${side}.apiName`} render={({ field }) => (
                                <Form.Item>
                                    <Form.Label help='How code follows the link from this side: officer.company.'>API name</Form.Label>
                                    <InputGroup>
                                        <InputGroupAddon className='font-normal'>
                                            {Ontology.Naming.getCamelCase(from.apiName)}.
                                        </InputGroupAddon>
                                        <Form.Control>
                                            <InputGroupInput {...field} />
                                        </Form.Control>
                                        <InputGroupAddon align='inline-end' className='font-normal'>
                                            {cardinality === 'one' ? '.get()' : '.all()'}
                                        </InputGroupAddon>
                                    </InputGroup>
                                    <Form.Message />
                                </Form.Item>
                            )} />
                        </div>
                    </section>
                )
            })}
        </>
    )
}

interface ObjectTypeNameProps {
    objectType: Ontology.ObjectType
    plural?:    boolean
}

/** An object type in a sentence: its icon and name, as a chip. */
function ObjectTypeName({ objectType, plural = false }: ObjectTypeNameProps) {
    return (
        <span className='inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 font-medium'>
            <ObjectTypeIcon ui={objectType.ui} size={16} />
            {plural ? objectType.pluralDisplayName : objectType.name}
        </span>
    )
}

interface PropertySelectProps {
    value:       string
    properties:  Record<Ontology.Property.ApiName, Ontology.Property>
    placeholder: string
    disabled:    boolean
    onChange:    (apiName: string) => void
}

function PropertySelect({ value, properties, placeholder, disabled, onChange }: PropertySelectProps) {
    return (
        <Select.Root value={value} onValueChange={onChange} disabled={disabled}>
            <Form.Control>
                <Select.Trigger size='default'>
                    <Select.Value placeholder={placeholder} />
                </Select.Trigger>
            </Form.Control>
            <Select.Content>
                {Object.entries(properties).map(([apiName, property]) => (
                    <Select.Item key={apiName} value={apiName}>
                        <span className='flex items-center gap-2'>
                            <PropertyTypeIcon type={property.type} />
                            {property.displayName}
                        </span>
                    </Select.Item>
                ))}
            </Select.Content>
        </Select.Root>
    )
}

/** The Library's trash dialog, trashing through Ontology so its lists drop it. */
export function openTrashLinkTypeDialog(linkType: Ontology.LinkType) {
    LibrarySDK.dialogs.resource.openTrash(linkType, () => OntologySDK.actions.linkType.trash(linkType))
}
