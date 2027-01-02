import { useFormContext } from 'react-hook-form'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { Form } from '@quarry/standard-ui/foundations/form'
import { HelpTip } from '@quarry/standard-ui/foundations/helpTip'
import { Input } from '@quarry/standard-ui/foundations/input'
import { Select } from '@quarry/standard-ui/foundations/select'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import type { Ontology } from '@quarry/shared/domain'
import { OntologySDK } from '../../sdk'
import { ObjectTypeIcon } from '../../ui/OntologyIcons'
import { PropertyTypeIcon } from '../../ui/PropertyTypeIcon'
import {
    SOURCES,
    getSources,
    type ActionTypeForm,
    type FormInput,
    type FormOutput,
    type MappingRow,
} from './constants'

// Property, the arrow, what it maps to, and the row's detail: the parameter's Required, or the static value.
const ROW = 'grid grid-cols-[minmax(0,1fr)_1rem_minmax(0,1fr)_9rem] items-start gap-3'

// What a static value looks like, by its property's type.
const STATIC_PLACEHOLDERS: Record<Ontology.Property.Type, string> = {
    string:    'Value',
    integer:   '0',
    long:      '0',
    double:    '0.0',
    decimal:   '0.00',
    boolean:   '',
    date:      '2026-01-31',
    timestamp: '2026-01-31T09:00:00Z',
}

// The object type, the parameter picking one of its objects (unless it creates), then where each property's value comes from.
export function MappingStep() {
    const form = useFormContext<FormInput, unknown, FormOutput>()
    const kind = form.watch('kind')
    const rows = form.watch('mappings')
    const objectParameter = form.watch('objectParameter')

    const [, [objectTypeRequest]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType.get(form.getValues('objectTypeRid') as Ontology.ObjectType.Rid)],
    )

    // Chosen and read by now: the first step's Next requires and fetches it.
    const objectType = objectTypeRequest.data!

    return (
        <>
            <div className='flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm font-medium'>
                <ObjectTypeIcon ui={objectType.ui} />
                {objectType.name}
                <span className='ml-auto font-normal text-muted-foreground'>{objectType.apiName}</span>
            </div>

            {kind !== 'create' && (
                <p className='flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground'>
                    Whoever runs it picks the
                    <span className='inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 font-medium text-foreground'>
                        <ObjectTypeIcon ui={objectType.ui} size={16} />
                        {objectParameter.displayName}
                    </span>
                    to change, in its form
                    {kind === 'create-or-modify' && '; left empty, it adds a new one'}.
                </p>
            )}

            <section className='flex flex-col'>
                <div className={`${ROW} pb-1 text-xs text-muted-foreground`}>
                    <span>Property</span>
                    <span />
                    <span className='flex items-center gap-1'>
                        Map to
                        <HelpTip label='About mapping'>
                            Where the property’s new value comes from when someone runs the action. Its own name: a field in the
                            action’s form, filled in by whoever runs it. Static value: the same value every time. Current user and
                            Current time: who runs it, and when. Generated ID: a new unique ID. Not mapped: left as it is.
                        </HelpTip>
                    </span>
                    <span />
                </div>

                {Object.keys(objectType.properties).map(apiName => (
                    <MappingRowFields
                        key={apiName}
                        form={form}
                        apiName={apiName}
                        row={rows[apiName]}
                        isPrimaryKey={apiName === objectType.primaryKey}
                        locked={kind === 'modify' && apiName === objectType.primaryKey}
                    />
                ))}
            </section>
        </>
    )
}

interface MappingRowFieldsProps {
    form:         ActionTypeForm
    apiName:      Ontology.Property.ApiName
    row:          MappingRow
    isPrimaryKey: boolean
    /** A modify's primary key: it identifies the object, so it's never written. */
    locked:       boolean
}

/** One property: its type and name, then where its value comes from and that source's detail. */
function MappingRowFields({ form, apiName, row, isPrimaryKey, locked }: MappingRowFieldsProps) {
    return (
        <div className={`${ROW} py-1`}>
            <span className='flex min-w-0 items-center gap-2 py-1.5 text-sm'>
                <PropertyTypeIcon type={row.type} />
                <span className='truncate'>{row.displayName}</span>
                {isPrimaryKey && <Icon name='key' size={11} className='shrink-0 text-muted-foreground' />}
            </span>

            <Icon name='arrow-right' size={14} className='mt-2 text-muted-foreground' />

            {locked
                ? (
                    <span className='flex h-8 items-center gap-2 rounded-md border border-input-border bg-muted/40 px-2.5 text-sm text-muted-foreground'>
                        <Icon name='key' size={12} />
                        Identifies the object
                    </span>
                )
                : <SourceField form={form} apiName={apiName} row={row} isPrimaryKey={isPrimaryKey} />}

            {row.source === 'parameter' && <RequiredField form={form} apiName={apiName} locked={isPrimaryKey} />}

            {row.source === 'static' && <StaticValueField form={form} apiName={apiName} type={row.type} />}
        </div>
    )
}

interface SourceFieldProps {
    form:         ActionTypeForm
    apiName:      Ontology.Property.ApiName
    row:          MappingRow
    isPrimaryKey: boolean
}

/** What it maps to: a parameter of its own (named after it), or a value the form never asks for. */
function SourceField({ form, apiName, row, isPrimaryKey }: SourceFieldProps) {
    return (
        <Form.Field control={form.control} name={`mappings.${apiName}.source`} render={({ field }) => (
            <Form.Item>
                <Select.Root value={field.value} onValueChange={field.onChange}>
                    <Form.Control>
                        <Select.Trigger size='default'>
                            <Select.Value />
                        </Select.Trigger>
                    </Form.Control>
                    {/* Each description starts under its title: past the 1.25rem icon and its 0.5rem gap. */}
                    <Select.Content className='[&_[data-slot=select-item-description]]:pl-7'>
                        {getSources(row.type, isPrimaryKey).map(source => {
                            if (source === 'parameter') {
                                return (
                                    <Select.Item key={source} value={source} description='A parameter of the form.'>
                                        <span className='flex items-center gap-2'>
                                            <PropertyTypeIcon type={row.type} />
                                            {row.displayName}
                                        </span>
                                    </Select.Item>
                                )
                            }

                            return (
                                <Select.Item key={source} value={source} description={SOURCES[source].description}>
                                    <SourceLabel icon={SOURCES[source].icon} title={SOURCES[source].title} />
                                </Select.Item>
                            )
                        })}
                    </Select.Content>
                </Select.Root>
                <Form.Message />
            </Form.Item>
        )} />
    )
}

interface SourceLabelProps {
    icon:  IconName
    title: string
}

// A row of its own: the item's text is a block, and the icon would sit above the title.
function SourceLabel({ icon, title }: SourceLabelProps) {
    return (
        <span className='flex items-center gap-2'>
            {/* As wide as a type's tile, so every title in the list starts in one column. */}
            <span className='grid size-5 shrink-0 place-items-center'>
                <Icon name={icon} size={14} />
            </span>
            {title}
        </span>
    )
}

interface RequiredFieldProps {
    form:    ActionTypeForm
    apiName: Ontology.Property.ApiName
    // The primary key's: a new object can't be made without its key.
    locked:  boolean
}

function RequiredField({ form, apiName, locked }: RequiredFieldProps) {
    return (
        <Form.Field control={form.control} name={`mappings.${apiName}.required`} render={({ field }) => (
            <Form.Item className='flex h-8 items-center gap-2'>
                <Form.Control>
                    <Checkbox checked={field.value} disabled={locked} onCheckedChange={checked => field.onChange(checked === true)} />
                </Form.Control>
                <Form.Label className={cn('font-normal text-muted-foreground', locked ? 'cursor-default' : 'cursor-pointer')}>Required</Form.Label>
            </Form.Item>
        )} />
    )
}

interface StaticValueFieldProps {
    form:    ActionTypeForm
    apiName: Ontology.Property.ApiName
    type:    Ontology.Property.Type
}

/** The value it's always set to: true or false for a boolean, typed for the rest. Empty sets it to null. */
function StaticValueField({ form, apiName, type }: StaticValueFieldProps) {
    return (
        <Form.Field control={form.control} name={`mappings.${apiName}.value`} render={({ field }) => (
            <Form.Item>
                {type === 'boolean'
                    ? (
                        <Select.Root value={field.value} onValueChange={field.onChange}>
                            <Form.Control>
                                <Select.Trigger size='default'>
                                    <Select.Value placeholder='Choose…' />
                                </Select.Trigger>
                            </Form.Control>
                            <Select.Content>
                                <Select.Item value='true'>true</Select.Item>
                                <Select.Item value='false'>false</Select.Item>
                            </Select.Content>
                        </Select.Root>
                    )
                    : (
                        <Form.Control>
                            <Input {...field} placeholder={STATIC_PLACEHOLDERS[type]} />
                        </Form.Control>
                    )}
                <Form.Message />
            </Form.Item>
        )} />
    )
}
