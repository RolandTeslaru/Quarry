import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate } from '@tanstack/react-router'
import { z } from 'zod'
import { Library } from '@quarry/shared/domain'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { Dialog } from '@quarry/standard-ui/foundations/dialog'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { resourceRoute } from '@/routes/shell.layout/components/apps'
import { ResourceInput } from '../ui/ResourceInput'

const Schema = Library.Resource.Creation.extend({
    name:      z.string().trim().min(1, 'Enter a name').pipe(Library.Resource.Name),
    parentRid: z.string({ error: 'Choose a project or folder' }).pipe(Library.Resource.Rid),
})

interface Props {
    dialog:     DialogSDK.TemplateProps
    title:      string
    parentRid?: Library.Resource.Rid
    create:     (request: Library.Resource.Creation) => Promise<Library.Resource.Base>
}



export function CreateResourceDialog({ dialog, title, parentRid, create }: Props) {

    const navigate = useNavigate()

    const form = useForm<z.input<typeof Schema>, unknown, z.output<typeof Schema>>({
        resolver:      zodResolver(Schema),
        defaultValues: {
            parentRid,
            name: '',
        },
    })

    const submitting = form.formState.isSubmitting

    async function submit(values: z.output<typeof Schema>) {

        let resource: Library.Resource.Base

        try {
            resource = await create(values)
        }
        catch {
            // The owning SDK reports the failure. Keep the form open for another attempt.
            form.setError('root', { type: 'server' })
            return
        }

        DialogSDK.actions.pop(dialog.entry.dialogId)

        await navigate(resourceRoute(resource.type, resource.rid))
    }

    return (
        <DialogSDK.Template {...dialog} dismissible={!submitting} className='w-[min(520px,calc(100vw-32px))]'>
            <Dialog.Header>
                <Dialog.Title>{title}</Dialog.Title>
            </Dialog.Header>
            <Dialog.Description className='sr-only'>Choose a name and a location in the Library.</Dialog.Description>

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
                        </fieldset>
                    </Dialog.Body>

                    <Dialog.Footer>
                        <Dialog.Cancel disabled={submitting}>Cancel</Dialog.Cancel>
                        <Dialog.Action type='submit' intent='primary' loading={submitting}>
                            Create
                        </Dialog.Action>
                    </Dialog.Footer>
                </form>
            </Form.Root>
        </DialogSDK.Template>
    )
}
