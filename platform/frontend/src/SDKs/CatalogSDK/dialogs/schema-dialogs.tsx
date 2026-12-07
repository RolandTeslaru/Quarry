import { useState } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { TableViewer } from '@quarry/standard-ui/components/TableViewer'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Dialog } from '@quarry/standard-ui/foundations/dialog'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { Select } from '@quarry/standard-ui/foundations/select'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Switch } from '@quarry/standard-ui/foundations/switch'
import { Catalog, type Dataset } from '@quarry/shared/domain'
import { errorMessage } from '@/SDKs/api'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ListView } from '@/components/ListView'
import { CatalogSDK } from '../sdk'

// The schema, with what the form says when a column's name is missing.
const Schema = Catalog.TabularSchema.Schema.extend({
    columns: Catalog.TabularSchema.Column.extend({ name: z.string().min(1, 'Name the column') }).array(),
})

/** What a CSV or JSON column can be read as. */
const TYPES = ['string', 'integer', 'long', 'double', 'boolean', 'date', 'timestamp'] as const

const DELIMITERS: Record<string, string> = {
    ',':  'Comma',
    ';':  'Semicolon',
    '\t': 'Tab',
    '|':  'Pipe',
}

/** Radix's Select can't hold an empty value: "none" stands for '' (no quote / no escape character). */
const NONE = 'none'

// A list cell holding a field: room around it, its focus ring not clipped, and level with its row's other field
// when one shows an error under it.
const FIELD_CELL = 'overflow-visible py-1 align-top'

interface Props {
    datasetRid: Dataset.Rid
    /** A raw dataset's first schema: it starts from the one detected from its files, not a saved one. */
    applying:   boolean
    dialog:     DialogSDK.TemplateProps
}

/** A schema for a raw dataset's files, starting from the one detected from them. Saving makes a new version, same files. */
export function openApplySchemaDialog(args: { datasetRid: Dataset.Rid }) {
    DialogSDK.actions.push(`apply-schema-${args.datasetRid}`, dialog => (
        <SchemaDialog datasetRid={args.datasetRid} applying dialog={dialog} />
    ))
}

/** How the dataset's files are read: a CSV's options and each column's type. Saving makes a new version, same files. */
export function openEditSchemaDialog(args: { datasetRid: Dataset.Rid }) {
    DialogSDK.actions.push(`edit-schema-${args.datasetRid}`, dialog => (
        <SchemaDialog datasetRid={args.datasetRid} applying={false} dialog={dialog} />
    ))
}

function SchemaDialog({ datasetRid, applying, dialog }: Props) {
    const [, [versionRequest, detectedRequest]] = CatalogSDK.useWith(
        () => null,
        query => [query.version(datasetRid), { ...query.detectedSchema(datasetRid), enabled: applying }],
    )

    const version = versionRequest.data?.version
    const current = (applying ? detectedRequest.data?.schema : version?.schema) ?? undefined
    const loading = versionRequest.isPending || (applying && detectedRequest.isPending)

    // Filled from the dataset's schema once it's read; the dialog stays the same template meanwhile.
    const form = useForm<Catalog.TabularSchema>({
        resolver: zodResolver(Schema),
        values:   current,
    })

    const { fields } = useFieldArray({ control: form.control, name: 'columns' })

    const [preview, setPreview] = useState<Catalog.API.Dataset.PreviewWithSchema.Response | null>(null)
    const [previewError, setPreviewError] = useState<string | null>(null)
    const [previewing, setPreviewing] = useState(false)

    const submitting = form.formState.isSubmitting
    const format = form.watch('reader.format')

    async function previewDraft() {
        if (!await form.trigger())
            return

        setPreviewing(true)
        setPreviewError(null)

        try {
            setPreview(await CatalogSDK.actions.dataset.previewWithSchema(datasetRid, form.getValues()))
        }
        catch (error) {
            setPreview(null)
            setPreviewError(errorMessage(error))
        }
        finally {
            setPreviewing(false)
        }
    }

    async function save(schema: Catalog.TabularSchema) {
        try {
            const { sequence } = await CatalogSDK.actions.dataset.setSchema(datasetRid, schema)

            NotificationSDK.toast.success(applying ? 'Schema applied' : 'Schema saved', { description: `The dataset is now at version ${sequence}, read this way.` })
            DialogSDK.actions.pop(dialog.entry.dialogId)
        }
        catch (error) {
            form.setError('root', { message: errorMessage(error) })
        }
    }

    return (
        <DialogSDK.Template
            {...dialog}
            dismissible={!submitting}
            className='w-[min(880px,calc(100vw-32px))]'
        >
            <Dialog.Header>
                <Dialog.Title>{applying ? 'Apply schema' : 'Edit schema'}</Dialog.Title>
                <Dialog.Description>
                    {applying
                        ? 'How the dataset’s files are read as a table, detected from the first of them. Applying makes a new version with the same files.'
                        : 'How the dataset’s files are read as a table. Saving makes a new version with the same files.'}
                </Dialog.Description>
            </Dialog.Header>

            <Form.Root {...form}>
                <form onSubmit={form.handleSubmit(save)} className='flex min-h-0 flex-col'>
                    <Dialog.Body>
                        {loading && <Skeleton className='h-48 w-full' />}

                        {version && version.files.length === 0 && (
                            <p className='type-secondary'>The dataset has no files yet: upload one first.</p>
                        )}

                        <ErrorNotice error={detectedRequest.error} />

                        {current && format === 'parquet' && (
                            <p className='type-secondary'>
                                Parquet files describe their own columns and types: there's nothing to change.
                            </p>
                        )}

                        {current && format !== 'parquet' && (
                            <fieldset disabled={submitting} className='flex flex-col gap-5'>
                                {format === 'csv' && (
                                    <section className='grid grid-cols-4 gap-3'>
                                        <Form.Field control={form.control} name='reader.delimiter' render={({ field }) => (
                                            <Form.Item>
                                                <Form.Label>Delimiter</Form.Label>
                                                <Select.Root value={field.value} onValueChange={field.onChange}>
                                                    <Form.Control>
                                                        <Select.Trigger size='sm'><Select.Value /></Select.Trigger>
                                                    </Form.Control>
                                                    <Select.Content>
                                                        {Object.keys(DELIMITERS).map(delimiter => (
                                                            <Select.Item key={delimiter} value={delimiter}>{DELIMITERS[delimiter]}</Select.Item>
                                                        ))}
                                                        {!DELIMITERS[field.value] && <Select.Item value={field.value}>“{field.value}”</Select.Item>}
                                                    </Select.Content>
                                                </Select.Root>
                                            </Form.Item>
                                        )} />

                                        <Form.Field control={form.control} name='reader.quote' render={({ field }) => (
                                            <Form.Item>
                                                <Form.Label>Quote</Form.Label>
                                                <Select.Root value={field.value || NONE} onValueChange={value => field.onChange(value === NONE ? '' : value)}>
                                                    <Form.Control>
                                                        <Select.Trigger size='sm'><Select.Value /></Select.Trigger>
                                                    </Form.Control>
                                                    <Select.Content>
                                                        <Select.Item value='"'>Double quote (")</Select.Item>
                                                        <Select.Item value="'">Single quote (')</Select.Item>
                                                        <Select.Item value={NONE}>None</Select.Item>
                                                    </Select.Content>
                                                </Select.Root>
                                            </Form.Item>
                                        )} />

                                        <Form.Field control={form.control} name='reader.escape' render={({ field }) => (
                                            <Form.Item>
                                                <Form.Label>Escape</Form.Label>
                                                <Select.Root value={field.value || NONE} onValueChange={value => field.onChange(value === NONE ? '' : value)}>
                                                    <Form.Control>
                                                        <Select.Trigger size='sm'><Select.Value /></Select.Trigger>
                                                    </Form.Control>
                                                    <Select.Content>
                                                        <Select.Item value='"'>Doubled quote ("")</Select.Item>
                                                        <Select.Item value={'\\'}>Backslash (\)</Select.Item>
                                                        <Select.Item value={NONE}>None</Select.Item>
                                                    </Select.Content>
                                                </Select.Root>
                                            </Form.Item>
                                        )} />

                                        <Form.Field control={form.control} name='reader.header' render={({ field }) => (
                                            <Form.Item>
                                                <Form.Label>Header row</Form.Label>
                                                <Form.Control>
                                                    <Switch checked={field.value} onCheckedChange={field.onChange} className='mt-1.5' />
                                                </Form.Control>
                                            </Form.Item>
                                        )} />
                                    </section>
                                )}

                                {/* The dialog scrolls a long list: it has no scroll of its own. */}
                                <ListView.Root>
                                    <ListView.Header>
                                        <ListView.Column>Column</ListView.Column>
                                        <ListView.Column className='w-52'>Type</ListView.Column>
                                    </ListView.Header>
                                    <ListView.Body>
                                        {fields.map((column, index) => (
                                            <ListView.Row key={column.id}>
                                                <ListView.Cell className={FIELD_CELL}>
                                                    <Form.Field control={form.control} name={`columns.${index}.name`} render={({ field }) => (
                                                        <Form.Item>
                                                            <Form.Control>
                                                                <Input size='sm' aria-label='Column name' {...field} />
                                                            </Form.Control>
                                                            <Form.Message />
                                                        </Form.Item>
                                                    )} />
                                                </ListView.Cell>

                                                <ListView.Cell className={FIELD_CELL}>
                                                    <Form.Field control={form.control} name={`columns.${index}.type`} render={({ field }) => (
                                                        <Form.Item>
                                                            <Select.Root value={field.value} onValueChange={field.onChange}>
                                                                <Form.Control>
                                                                    <Select.Trigger size='sm' aria-label='Type'><Select.Value /></Select.Trigger>
                                                                </Form.Control>
                                                                <Select.Content>
                                                                    {TYPES.map(type => <Select.Item key={type} value={type}>{type}</Select.Item>)}
                                                                    {!TYPES.includes(field.value as typeof TYPES[number]) && (
                                                                        <Select.Item value={field.value}>{field.value}</Select.Item>
                                                                    )}
                                                                </Select.Content>
                                                            </Select.Root>
                                                        </Form.Item>
                                                    )} />
                                                </ListView.Cell>
                                            </ListView.Row>
                                        ))}
                                    </ListView.Body>
                                </ListView.Root>

                                <section className='flex flex-col gap-2'>
                                    <div className='flex items-center justify-between'>
                                        <h3 className='type-label'>Preview</h3>
                                        <Button size='sm' icon='eye-open' loading={previewing} onClick={() => void previewDraft()}>
                                            Preview with these settings
                                        </Button>
                                    </div>

                                    <ErrorNotice error={previewError} />

                                    {/* Its room is kept before there's a preview, so the dialog doesn't grow when one comes. */}
                                    <div className='flex h-56 items-center justify-center overflow-hidden rounded-md border border-border'>
                                        {preview?.schema
                                            ? <TableViewer columns={preview.schema.columns} rows={preview.rows} />
                                            : <p className='type-secondary'>The first rows, read with these settings, show here.</p>}
                                    </div>
                                </section>
                            </fieldset>
                        )}

                        <ErrorNotice error={form.formState.errors.root?.message ?? null} />
                    </Dialog.Body>

                    <Dialog.Footer>
                        <Dialog.Cancel disabled={submitting}>Cancel</Dialog.Cancel>
                        <Dialog.Action type='submit' intent='primary' loading={submitting} disabled={!current || format === 'parquet'}>
                            {applying ? 'Apply schema' : 'Save schema'}
                        </Dialog.Action>
                    </Dialog.Footer>
                </form>
            </Form.Root>
        </DialogSDK.Template>
    )
}
