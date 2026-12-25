import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useNavigate } from '@tanstack/react-router'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { Dialog } from '@quarry/standard-ui/foundations/dialog'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { Dataset, Library } from '@quarry/shared/domain'
import { errorMessage } from '@/SDKs/api'
import { ErrorNotice } from '@/components/ErrorNotice'
import { FileDrop } from '@/components/FileDrop'
import { ResourceInput } from '@/SDKs/LibrarySDK/ui/ResourceInput'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { DatasetsSDK } from '../sdk'

// The upload's fields (its mode), the file itself, and the folder a new dataset goes in.
const Schema = Dataset.API.Upload.Fields.extend({
    file:      z.instanceof(File, { error: 'Choose a CSV, Parquet or JSON file' }),
    parentRid: Library.Resource.Rid.optional(),
})

const NewDatasetSchema = Schema.extend({
    parentRid: Schema.shape.parentRid.refine(rid => rid !== undefined, 'Choose a project or folder'),
})

type FormInput  = z.input<typeof Schema>
type FormOutput = z.output<typeof Schema>

/** Where the file goes: a new dataset in a folder, or a new version of an existing dataset. */
type UploadTarget =
    | { kind: 'new'; parentRid?: Library.Resource.Rid }
    | { kind: 'dataset'; datasetRid: Dataset.Rid }

interface Props {
    target: UploadTarget
    dialog: DialogSDK.TemplateProps
}

const ACCEPTED_FILES = {
    'text/csv':                        ['.csv'],
    'application/vnd.apache.parquet':  ['.parquet'],
    'application/json':                ['.json', '.jsonl', '.ndjson'],
}

/** A new dataset from a CSV, Parquet or JSON file, in this folder or one chosen in the dialog; opens it when it's created. */
export function openCreateDatasetFromFileDialog(args: { parentRid?: Library.Resource.Rid } = {}) {
    DialogSDK.actions.push('create-dataset', dialog => (
        <UploadDialog target={{ kind: 'new', parentRid: args.parentRid }} dialog={dialog} />
    ))
}

/** A new version of this dataset from a file: snapshot (replace) or append. */
export function openUploadToDatasetDialog(args: { datasetRid: Dataset.Rid }) {
    DialogSDK.actions.push(`upload-${args.datasetRid}`, dialog => (
        <UploadDialog target={{ kind: 'dataset', datasetRid: args.datasetRid }} dialog={dialog} />
    ))
}

function UploadDialog({ target, dialog }: Props) {
    const navigate = useNavigate()

    const form = useForm<FormInput, unknown, FormOutput>({
        resolver:      zodResolver(target.kind === 'new' ? NewDatasetSchema : Schema),
        defaultValues: {
            mode:      'snapshot',
            parentRid: target.kind === 'new' ? target.parentRid : undefined,
        },
    })

    const submitting = form.formState.isSubmitting

    async function upload({ file, mode, parentRid }: FormOutput) {
        if (target.kind === 'dataset') {
            const { dataset } = await DatasetsSDK.actions.dataset.upload(target.datasetRid, mode, file)

            NotificationSDK.toast.success(`Uploaded ${file.name}`, {
                description: `${dataset.name} is now at version ${dataset.lastSequence}.`,
            })

            return
        }

        const { dataset } = await DatasetsSDK.actions.dataset.createFromFile(parentRid!, file)

        NotificationSDK.toast.success(`Created dataset ${dataset.name}`, { description: `From ${file.name}.` })

        await navigate(resourceRoute('dataset', dataset.rid))
    }

    async function submit(values: FormOutput) {
        try {
            await upload(values)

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
            className='w-[min(520px,calc(100vw-32px))]'
        >
            <Dialog.Header>
                <Dialog.Title>{target.kind === 'new' ? 'New dataset from file' : 'Upload file'}</Dialog.Title>
                {/* For screen readers only: the field says the rest. */}
                <Dialog.Description className='sr-only'>Choose a CSV, Parquet or JSON file to upload.</Dialog.Description>
            </Dialog.Header>

            <Form.Root {...form}>
                <form onSubmit={form.handleSubmit(submit)} className='flex min-h-0 flex-col'>
                    <Dialog.Body>
                        <fieldset disabled={submitting} className='flex flex-col gap-4'>
                            {target.kind === 'dataset' && (
                                <Form.Field control={form.control} name='mode' render={({ field }) => (
                                    <Form.Item>
                                        <Form.Label>Mode</Form.Label>
                                        {/* On the Root: Tabs.List takes the control's ref over its own and loses its indicator. */}
                                        <Form.Control>
                                            <Tabs.Root value={field.value} onValueChange={field.onChange}>
                                                <Tabs.List variant='accent' className='w-full'>
                                                    <Tabs.Trigger value='snapshot' className='flex-1'>Snapshot: replace</Tabs.Trigger>
                                                    <Tabs.Trigger value='append' className='flex-1'>Append: add</Tabs.Trigger>
                                                </Tabs.List>
                                            </Tabs.Root>
                                        </Form.Control>
                                        <Form.Message />
                                    </Form.Item>
                                )} />
                            )}

                            <Form.Field control={form.control} name='file' render={({ field }) => (
                                <Form.Item>
                                    <Form.Label>File</Form.Label>
                                    <Form.Control>
                                        <FileDrop
                                            value={field.value}
                                            onChange={field.onChange}
                                            accept={ACCEPTED_FILES}
                                            hint='CSV, Parquet or JSON (.json, .jsonl)'
                                            disabled={submitting}
                                        />
                                    </Form.Control>
                                    <Form.Message />
                                </Form.Item>
                            )} />

                            {target.kind === 'new' && !target.parentRid && (
                                <Form.Field control={form.control} name='parentRid' render={({ field }) => (
                                    <Form.Item>
                                        <Form.Label>Location</Form.Label>
                                        <Form.Control>
                                            <ResourceInput
                                                value={(field.value as Library.Resource.Rid | undefined) ?? null}
                                                onChange={folder => field.onChange(folder.rid)}
                                                accept={['project', 'folder']}
                                                placeholder='Choose a project or folder'
                                            />
                                        </Form.Control>
                                        <Form.Message />
                                    </Form.Item>
                                )} />
                            )}
                        </fieldset>

                        <ErrorNotice error={form.formState.errors.root?.message ?? null} />
                    </Dialog.Body>

                    <Dialog.Footer>
                        <Dialog.Cancel disabled={submitting}>Cancel</Dialog.Cancel>
                        <Dialog.Action type='submit' intent='primary' loading={submitting}>
                            Upload
                        </Dialog.Action>
                    </Dialog.Footer>
                </form>
            </Form.Root>
        </DialogSDK.Template>
    )
}
