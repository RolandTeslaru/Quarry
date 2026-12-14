import { useFormContext } from 'react-hook-form'
import type { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { Select } from '@quarry/standard-ui/foundations/select'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { Textarea } from '@quarry/standard-ui/foundations/textarea'
import { App } from '@/AppKit'
import { PROPERTY_TYPE_LABELS, PropertyTypeIcon } from '@/SDKs/OntologySDK/ui/PropertyTypeIcon'
import type { PropertiesInput } from '@/SDKs/OntologySDK/ui/properties/form'

interface Props {
    index:        number
    columns:      Record<string, Ontology.Property.Type>
    selectColumn: (index: number, column: string) => void
    onClose:      () => void
    onRemove:     () => void
}



export function PropertySidebar({ index, columns, selectColumn, onClose, onRemove }: Props) {

    const form     = useFormContext<PropertiesInput>()
    const property = form.watch(`properties.${index}`)

    const { isSubmitting, submitCount } = form.formState
    const { column, displayName, type } = property

    return (
        <App.RightSidebar className='w-85'>
            <header className='flex items-center gap-2 pt-3 pr-3 pl-4'>
                {column && <PropertyTypeIcon type={type} />}
                <h2 className='min-w-0 flex-1 truncate type-section-title' title={displayName}>
                    {displayName || 'New property'}
                </h2>
                <Button
                    variant='minimal'
                    intent='danger'
                    icon='trash'
                    aria-label='Remove property'
                    disabled={isSubmitting}
                    onClick={onRemove}
                />
                <Button
                    variant='minimal'
                    icon='small-cross'
                    aria-label='Close property details'
                    onClick={onClose}
                />
            </header>

            <Tabs.Root key={submitCount} defaultValue={column ? 'general' : 'source'} className='gap-0'>
                <Tabs.List variant='underline' className='border-b px-4' aria-label='Property details'>
                    <Tabs.Trigger value='general'>General</Tabs.Trigger>
                    <Tabs.Trigger value='source'>Source</Tabs.Trigger>
                </Tabs.List>

                <Tabs.Content value='general' className='mt-0 flex flex-col gap-5 p-4'>
                    <Form.Field
                        control={form.control}
                        name={`properties.${index}.displayName`}
                        render={({ field }) => (
                            <Form.Item>
                                <Form.Label>Name</Form.Label>
                                <Form.Control>
                                    <Input {...field} disabled={isSubmitting} />
                                </Form.Control>
                                <Form.Message />
                            </Form.Item>
                        )}
                    />

                    <Form.Field
                        control={form.control}
                        name={`properties.${index}.apiName`}
                        render={({ field }) => (
                            <Form.Item>
                                <Form.Label help='The name code uses to read this property.'>API name</Form.Label>
                                <Form.Control>
                                    <Input {...field} disabled={isSubmitting} />
                                </Form.Control>
                                <Form.Message />
                            </Form.Item>
                        )}
                    />

                    <Form.Field
                        control={form.control}
                        name={`properties.${index}.description`}
                        render={({ field }) => (
                            <Form.Item>
                                <Form.Label>Description</Form.Label>
                                <Form.Control>
                                    <Textarea
                                        {...field}
                                        value={field.value ?? ''}
                                        placeholder='Optional'
                                        disabled={isSubmitting}
                                        onChange={event => field.onChange(event.target.value || null)}
                                    />
                                </Form.Control>
                                <Form.Message />
                            </Form.Item>
                        )}
                    />
                </Tabs.Content>

                <Tabs.Content value='source' className='mt-0 p-4'>
                    <Form.Field
                        control={form.control}
                        name={`properties.${index}.column`}
                        render={({ field }) => (
                            <Form.Item>
                                <Form.Label>Dataset column</Form.Label>
                                <Select.Root
                                    value={field.value}
                                    disabled={isSubmitting}
                                    onValueChange={value => selectColumn(index, value)}
                                >
                                    <Form.Control>
                                        <Select.Trigger size='default' ref={field.ref}>
                                            <Select.Value placeholder='Choose a column…' />
                                        </Select.Trigger>
                                    </Form.Control>
                                    <Select.Content>
                                        {Object.entries(columns).map(([name, columnType]) => (
                                            <Select.Item key={name} value={name}>
                                                <PropertyTypeIcon type={columnType} />
                                                <span className='truncate'>{name}</span>
                                            </Select.Item>
                                        ))}
                                    </Select.Content>
                                </Select.Root>
                                <Form.Message />
                            </Form.Item>
                        )}
                    />
                </Tabs.Content>

                {column && (
                    <dl className='flex flex-col gap-2 px-4 pb-4'>
                        <dt className='type-label'>Type</dt>
                        <dd className='flex items-center gap-2 type-body'>
                            <PropertyTypeIcon type={type} />
                            {PROPERTY_TYPE_LABELS[type]}
                        </dd>
                    </dl>
                )}
            </Tabs.Root>
        </App.RightSidebar>
    )
}
