import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate } from '@tanstack/react-router'
import type { z } from 'zod'
import type { Library, Mediaset } from '@quarry/shared/domain'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { Dialog } from '@quarry/standard-ui/foundations/dialog'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { Select } from '@quarry/standard-ui/foundations/select'
import { ResourceInput } from '@/SDKs/LibrarySDK/ui/ResourceInput'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { MediasetsSDK } from '../sdk'
import { formats, Schema } from './configuration'

interface CreateArgs {
    parentRid?: Library.Resource.Rid
}



export function openCreateMediasetDialog(args: CreateArgs = {}) {
    DialogSDK.actions.push('create-mediaset', dialog => (
        <CreateMediasetDialog {...args} dialog={dialog} />
    ))
}



function CreateMediasetDialog({ parentRid, dialog }: CreateArgs & { dialog: DialogSDK.TemplateProps }) {

    const navigate = useNavigate()
    const form     = useForm<z.input<typeof Schema>, unknown, z.output<typeof Schema>>({
        resolver: zodResolver(Schema),
        defaultValues: {
            parentRid,
            name:   '',
            format: 'multimodal',
        },
    })

    const submitting = form.formState.isSubmitting

    async function submit(request: Mediaset.API.Create.Request) {

        let mediaset: Mediaset

        try {
            mediaset = await MediasetsSDK.actions.mediaset.create(request)
        }
        catch {
            form.setError('root', { type: 'server' })
            return
        }

        DialogSDK.actions.pop(dialog.entry.dialogId)
        await navigate(resourceRoute(mediaset.type, mediaset.rid))
    }

    return (
        <DialogSDK.Template {...dialog} dismissible={!submitting} className='w-[min(520px,calc(100vw-32px))]'>
            <Dialog.Header>
                <Dialog.Title>New mediaset</Dialog.Title>
            </Dialog.Header>
            <Dialog.Description className='sr-only'>Choose a name, location and media format.</Dialog.Description>

            <Form.Root {...form}>
                <form onSubmit={form.handleSubmit(submit)} autoComplete='off' className='flex min-h-0 flex-col'>
                    <Dialog.Body>
                        <fieldset disabled={submitting} className='flex flex-col gap-4'>
                            <Form.Field control={form.control} name='name' render={({ field }) => (
                                <Form.Item>
                                    <Form.Label>Name</Form.Label>
                                    <Form.Control>
                                        <Input {...field} autoFocus />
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
                                            onChange={folder => field.onChange(folder.rid)}
                                            accept={['project', 'folder']}
                                            placeholder='Choose a project or folder'
                                        />
                                    </Form.Control>
                                    <Form.Message />
                                </Form.Item>
                            )} />

                            <Form.Field control={form.control} name='format' render={({ field }) => (
                                <Form.Item>
                                    <Form.Label>Media format</Form.Label>
                                    <Select.Root value={field.value} onValueChange={field.onChange}>
                                        <Form.Control>
                                            <Select.Trigger><Select.Value /></Select.Trigger>
                                        </Form.Control>
                                        <Select.Content>
                                            {Object.entries(formats).map(([key, configuration]) => (
                                                <Select.Item key={key} value={key}>
                                                    <span className='capitalize'>{configuration.schemaType}</span>
                                                    {' · '}
                                                    {configuration.primaryFormat?.toUpperCase() ?? 'Any file'}
                                                </Select.Item>
                                            ))}
                                        </Select.Content>
                                    </Select.Root>
                                    <Form.Description>The format is fixed once the mediaset is created.</Form.Description>
                                    <Form.Message />
                                </Form.Item>
                            )} />
                        </fieldset>
                    </Dialog.Body>
                    <Dialog.Footer>
                        <Dialog.Cancel disabled={submitting}>Cancel</Dialog.Cancel>
                        <Dialog.Action type='submit' intent='primary' loading={submitting}>Create</Dialog.Action>
                    </Dialog.Footer>
                </form>
            </Form.Root>
        </DialogSDK.Template>
    )
}
