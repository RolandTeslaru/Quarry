import { useEffect, useRef, useState } from 'react'
import { useForm, useFormContext } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import type { Ontology } from '@quarry/shared/domain'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Card } from '@quarry/standard-ui/foundations/card'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Table } from '@quarry/standard-ui/foundations/table'
import { App } from '@/AppKit'
import { ErrorNotice } from '@/components/ErrorNotice'
import { errorMessage } from '@/SDKs/api'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { PropertyTypeIcon } from '@/SDKs/OntologySDK/ui/PropertyTypeIcon'
import { EditPropertiesSchema, getPropertyDefaults, type PropertiesInput } from '@/SDKs/OntologySDK/ui/properties/form'
import { PropertyRoleFields } from '@/SDKs/OntologySDK/ui/properties/PropertyRoleFields'
import { useProperties } from '@/SDKs/OntologySDK/ui/properties/useProperties'
import { PropertySidebar } from './PropertySidebar'
import { PropertyRoles, TypeCardSkeleton } from './TypeCard'

type PropertiesOutput = z.output<typeof EditPropertiesSchema>

interface Props {
    objectType: Ontology.ObjectType
}



export function ObjectTypeProperties({ objectType }: Props) {

    const form = useForm<PropertiesInput, unknown, PropertiesOutput>({
        resolver:      zodResolver(EditPropertiesSchema),
        mode:          'onChange',
        defaultValues: getPropertyDefaults(objectType),
    })

    const [selected, select] = useState<number | null>(null)
    const loaded             = useRef(objectType)

    const { isDirty } = form.formState

    function reset(source: Ontology.ObjectType) {
        loaded.current = source
        select(null)
        form.reset(getPropertyDefaults(source))
    }

    // Defer background updates until the user finishes or undoes their edits.
    useEffect(() => {
        if (!isDirty && loaded.current !== objectType)
            reset(objectType)
    }, [objectType, isDirty])

    async function save(values: PropertiesOutput) {

        try {
            const saved = await OntologySDK.actions.objectType.replace(objectType.rid, {
                apiName:           objectType.apiName,
                pluralDisplayName: objectType.pluralDisplayName,
                ui:                objectType.ui,
                backingDatasetRid: objectType.backingDatasetRid,
                ...values,
            })

            reset(saved)
            NotificationSDK.toast.success(`Saved ${saved.name}’s properties`)
        }
        catch (error) {
            form.setError('root', { message: errorMessage(error) })
        }
    }

    return (
        <Form.Root {...form}>
            <form className='contents' onSubmit={form.handleSubmit(save)} autoComplete='off'>
                <PropertiesEditor
                    objectType={objectType}
                    selected={selected}
                    select={select}
                    discard={() => reset(objectType)}
                />
            </form>
        </Form.Root>
    )
}



interface EditorProps extends Props {
    selected: number | null
    select:   (index: number | null) => void
    discard:  () => void
}



function PropertiesEditor({ objectType, selected, select, discard }: EditorProps) {

    const {
        form,
        properties,
        columns,
        rows,
        versionRequest,
        unmapped,
        selectColumn,
        addProperty,
        addAllColumns,
    } = useProperties(objectType.backingDatasetRid)

    const { isDirty, isSubmitting, errors } = form.formState

    if (versionRequest.isPending) {
        return (
            <App.Content>
                <TypeCardSkeleton />
            </App.Content>
        )
    }

    function add() {
        select(rows.length)
        addProperty()
    }

    function remove(index: number) {
        select(null)
        properties.remove(index)
    }

    return (
        <>
            <App.Content>
                <div className='mx-auto flex w-full max-w-225 flex-col gap-5 p-6'>
                    <header className='flex flex-wrap items-center justify-between gap-2'>
                        <h1 className='flex items-center gap-2 type-page-title'>
                            Properties
                            <span className='rounded-sm bg-secondary px-1.5 type-secondary'>{rows.length}</span>
                        </h1>
                        {isDirty && (
                            <div className='flex gap-2'>
                                <Button disabled={isSubmitting} onClick={discard}>Discard</Button>
                                <Button type='submit' intent='primary' loading={isSubmitting}>Save changes</Button>
                            </div>
                        )}
                    </header>

                    <ErrorNotice error={versionRequest.error} />

                    <Card.Root className='@container gap-0 py-0'>
                        <PropertiesTable fields={properties.fields} selected={selected} select={select} />

                        <div className='flex flex-wrap gap-2 border-t p-3'>
                            <Button
                                icon='plus'
                                onClick={add}
                                disabled={isSubmitting || !Object.keys(columns).length}
                            >
                                Add properties
                            </Button>
                            <Button
                                icon='add-column-right'
                                variant='minimal'
                                disabled={isSubmitting || !unmapped.length}
                                onClick={addAllColumns}
                            >
                                Add all columns
                            </Button>
                        </div>
                        <ErrorNotice error={errors.properties?.root?.message ?? errors.properties?.message} />
                    </Card.Root>

                    <Card.Root className='px-4'>
                        <PropertyRoleFields />
                    </Card.Root>
                </div>
            </App.Content>

            {selected !== null && (
                <PropertySidebar
                    key={properties.fields[selected].id}
                    index={selected}
                    columns={columns}
                    selectColumn={selectColumn}
                    onClose={() => select(null)}
                    onRemove={() => remove(selected)}
                />
            )}
        </>
    )
}



interface TableProps extends Pick<EditorProps, 'selected' | 'select'> {
    fields: ReturnType<typeof useProperties>['properties']['fields']
}



function PropertiesTable({ fields, selected, select }: TableProps) {

    const form = useFormContext<PropertiesInput>()

    const [rows, primaryKey, title] = form.watch(['properties', 'primaryKey', 'titleProperty'])

    return (
        <Table.Root className='whitespace-nowrap'>
            <Table.Header>
                <Table.Row>
                    <Table.Head className='pl-4'>Name</Table.Head>
                    <Table.Head>API name</Table.Head>
                    <Table.Head className='hidden @md:table-cell'>Column</Table.Head>
                    <Table.Head className='hidden @xl:table-cell'>Description</Table.Head>
                </Table.Row>
            </Table.Header>
            <Table.Body>
                {fields.map(({ id }, index) => {
                    const row   = rows[index]
                    const error = form.formState.errors.properties?.[index]

                    return (
                        <Table.Row
                            key={id}
                            className='cursor-pointer aria-selected:bg-highlight'
                            aria-selected={selected === index}
                            onClick={() => select(index)}
                        >
                            <Table.Cell className='py-1 pl-2'>
                                <Button variant='minimal' size='sm' aria-pressed={selected === index}>
                                    {row.column && <PropertyTypeIcon type={row.type} />}
                                    {row.displayName || 'New property'}
                                    <PropertyRoles
                                        isTitle={title === row.rowId}
                                        isPrimaryKey={primaryKey === row.rowId}
                                    />
                                </Button>
                                {error && (
                                    <p role='alert' className='pl-2 type-secondary whitespace-normal text-destructive'>
                                        {error.displayName?.message ?? error.apiName?.message ?? error.column?.message}
                                    </p>
                                )}
                            </Table.Cell>
                            <Table.Cell className='text-muted-foreground'>{row.apiName}</Table.Cell>
                            <Table.Cell className='hidden @md:table-cell'>{row.column}</Table.Cell>
                            <Table.Cell className='hidden max-w-64 truncate text-muted-foreground @xl:table-cell'>
                                {row.description}
                            </Table.Cell>
                        </Table.Row>
                    )
                })}
            </Table.Body>
        </Table.Root>
    )
}
