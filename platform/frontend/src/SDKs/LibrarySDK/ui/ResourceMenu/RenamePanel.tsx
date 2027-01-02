import { use } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { PanelStackContext } from '@quarry/standard-ui/foundations/panelStack'
import { Panel, PanelError, StackedContext } from '@/components/StackedMenu'
import { RenameSchema, type RenameInput, type RenameOutput } from '../../dialogs/resource-dialogs'
import { LibrarySDK } from '../../sdk'
import type { MenuResource } from './resource'

interface Props {
    resource: MenuResource
}



export function RenamePanel({ resource }: Props) {

    const stack     = use(PanelStackContext)
    const { close } = use(StackedContext)

    const form = useForm<RenameInput, unknown, RenameOutput>({
        resolver:      zodResolver(RenameSchema),
        defaultValues: { name: resource.name },
    })

    const { errors, isSubmitting } = form.formState

    async function handleSubmit(request: RenameOutput) {
        try {
            await LibrarySDK.actions.resource.rename(resource, request)

            close()
        }
        catch (error) {
            form.setError('root', error as Error)
        }
    }

    return (
        <Panel title='Rename' className='w-72'>
            <Form.Root {...form}>
                <form autoComplete='off' className='flex flex-col p-2 pt-1' onSubmit={form.handleSubmit(handleSubmit)}>
                    <Form.Field control={form.control} name='name' render={({ field }) => (
                        <Form.Item>
                            <Form.Control>
                                <Input {...field} autoFocus size='sm' aria-label='Name'
                                    onFocus={event => event.currentTarget.select()}
                                />
                            </Form.Control>
                            <Form.Message />
                        </Form.Item>
                    )} />
                    {errors.root && <PanelError error={errors.root} />}

                    <div className='mt-2 flex justify-end gap-1'>
                        <Button size='sm' variant='minimal' disabled={isSubmitting} onClick={stack.pop}>Cancel</Button>
                        <Button type='submit' size='sm' intent='primary' loading={isSubmitting}>Rename</Button>
                    </div>
                </form>
            </Form.Root>
        </Panel>
    )
}
