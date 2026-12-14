import { useDropzone } from 'react-dropzone'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Foundations, Mediaset } from '@quarry/shared/domain'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Dialog } from '@quarry/standard-ui/foundations/dialog'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Select } from '@quarry/standard-ui/foundations/select'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { fileSize } from '@/utils/format'
import { MediasetsSDK } from '../sdk'

const Schema = Mediaset.API.Upload.Fields.extend({
    files: z.array(z.instanceof(File)).min(1, 'Choose at least one file'),
})

interface UploadArgs {
    mediaset: Mediaset
}



export function openUploadDialog({ mediaset }: UploadArgs) {

    const session = Foundations.uuidv7()

    DialogSDK.actions.push(`upload-${mediaset.rid}`, dialog => (
        <UploadDialog key={session} mediaset={mediaset} dialog={dialog} />
    ))
}



function UploadDialog({ mediaset, dialog }: UploadArgs & { dialog: DialogSDK.TemplateProps }) {

    const form = useForm<z.input<typeof Schema>, unknown, z.output<typeof Schema>>({
        resolver: zodResolver(Schema),
        defaultValues: {
            mode:  'update',
            files: [],
        },
    })

    const submitting = form.formState.isSubmitting
    const files      = form.watch('files')
    const format     = mediaset.primaryFormat?.toUpperCase()
    const hint       = format ? `${format} files only` : 'Any file format'

    const { getInputProps, getRootProps, isDragActive } = useDropzone({
        disabled: submitting,
        onDrop:   added => form.setValue('files', [...files, ...added], { shouldValidate: true }),
    })

    async function submit(values: z.output<typeof Schema>) {

        try {
            await MediasetsSDK.actions.mediaset.upload(mediaset.rid, values.files, values.mode)
        }
        catch {
            form.setError('root', { type: 'server' })
            return
        }

        DialogSDK.actions.pop(dialog.entry.dialogId)
        NotificationSDK.toast.success(values.files.length === 1 ? 'File uploaded' : 'Files uploaded')
    }

    return (
        <DialogSDK.Template {...dialog} dismissible={!submitting} className='w-[min(520px,calc(100vw-32px))]'>
            <Dialog.Header>
                <Dialog.Title>Upload media</Dialog.Title>
            </Dialog.Header>
            <Dialog.Description className='sr-only'>Upload files to {mediaset.name}.</Dialog.Description>

            <Form.Root {...form}>
                <form onSubmit={form.handleSubmit(submit)} className='flex min-h-0 flex-col'>
                    <Dialog.Body>
                        <fieldset disabled={submitting} className='flex flex-col gap-4'>
                            <Form.Field control={form.control} name='files' render={({ field }) => (
                                <Form.Item>
                                    <Form.Label>Files</Form.Label>
                                    <Form.Control>
                                        <div {...getRootProps()} className={cn(
                                            'surface flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2',
                                            'rounded-lg border border-dashed hover:bg-muted',
                                            isDragActive && 'border-primary bg-highlight',
                                        )}>
                                            <input {...getInputProps()} />
                                            <Icon name='upload' size={20} />
                                            <span className='type-body'>Drop files here or click to browse</span>
                                            <span className='type-secondary'>{hint}</span>
                                        </div>
                                    </Form.Control>
                                    <Form.Message />
                                    {files.map((file, index) => (
                                        <div key={index} className='flex items-center gap-2'>
                                            <span className='min-w-0 flex-1 truncate type-body'>{file.name}</span>
                                            <span className='type-secondary'>{fileSize(file.size)}</span>
                                            <Button
                                                type='button'
                                                variant='minimal'
                                                size='icon-xs'
                                                icon='cross'
                                                aria-label={`Remove ${file.name}`}
                                                onClick={() => field.onChange(files.filter((_, i) => i !== index))}
                                            />
                                        </div>
                                    ))}
                                </Form.Item>
                            )} />

                            <Form.Field control={form.control} name='mode' render={({ field }) => (
                                <Form.Item>
                                    <Form.Label>Upload mode</Form.Label>
                                    <Select.Root value={field.value} onValueChange={field.onChange}>
                                        <Form.Control>
                                            <Select.Trigger><Select.Value /></Select.Trigger>
                                        </Form.Control>
                                        <Select.Content>
                                            <Select.Item value='update'>Update · Add or replace matching files</Select.Item>
                                            <Select.Item value='append'>Append · Add new files only</Select.Item>
                                            <Select.Item value='snapshot'>Snapshot · Replace all files</Select.Item>
                                        </Select.Content>
                                    </Select.Root>
                                    <Form.Description>
                                        All files commit together as one version. A snapshot replaces the entire set.
                                        Earlier versions stay in history.
                                    </Form.Description>
                                </Form.Item>
                            )} />
                        </fieldset>
                    </Dialog.Body>
                    <Dialog.Footer>
                        <Dialog.Cancel disabled={submitting}>Cancel</Dialog.Cancel>
                        <Dialog.Action type='submit' intent='primary' loading={submitting}>
                            {submitting ? 'Uploading…' : 'Upload'}
                        </Dialog.Action>
                    </Dialog.Footer>
                </form>
            </Form.Root>
        </DialogSDK.Template>
    )
}
