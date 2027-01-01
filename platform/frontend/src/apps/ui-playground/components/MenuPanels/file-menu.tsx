import { use } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '@quarry/standard-ui/foundations/button'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { PanelStackContext } from '@quarry/standard-ui/foundations/panelStack'
import { Icon } from '@quarry/standard-ui/icons'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { Panel, PanelError, PanelItem, StackedContext } from '@/components/StackedMenu'
import type { Confirmation } from '@/components/StackedMenu/ConfirmPanel'
import { ResourceIcon } from '@/components/ResourceIcon'
import { openConfirmDialog, PlaygroundConfirmPanel } from './confirmation'
import type { SampleFile } from './files'
import { sendRequest, SettingsContext } from './settings'

interface Props {
    file:     SampleFile
    onRename: (name: string) => void
    onTrash:  () => void
}



export function FileMenuItems({ file, onRename, onTrash }: Props) {

    const settings = use(SettingsContext)

    const trash: Confirmation = {
        title:        `Move “${file.name}” to the trash?`,
        description:  'It leaves the Library. You can restore it from the trash for 30 days.',
        approveLabel: 'Move to trash',
        intent:       'danger',
        onApprove:    handleTrash,
    }

    async function handleTrash() {
        await sendRequest(settings)

        onTrash()
        NotificationSDK.toast.success(`Moved “${file.name}” to the trash`)
    }

    return (
        <>
            <DropdownMenu.Item>
                <Icon name='folder-open' />
                Open
            </DropdownMenu.Item>
            <PanelItem icon='edit' panel={<RenamePanel file={file} onRename={onRename} />}>Rename…</PanelItem>
            <DropdownMenu.Sub>
                <DropdownMenu.SubTrigger>
                    <Icon name='duplicate' />
                    Copy
                </DropdownMenu.SubTrigger>
                <DropdownMenu.SubContent>
                    <DropdownMenu.Item>Name</DropdownMenu.Item>
                    <DropdownMenu.Item>Link</DropdownMenu.Item>
                </DropdownMenu.SubContent>
            </DropdownMenu.Sub>

            <DropdownMenu.Separator />

            {settings.confirmIn === 'panel' && (
                <PanelItem icon='trash' variant='destructive' panel={<TrashPanel file={file} confirmation={trash} />}>
                    Move to trash…
                </PanelItem>
            )}
            {settings.confirmIn === 'dialog' && (
                <DropdownMenu.Item variant='destructive' onSelect={() => openConfirmDialog(trash)}>
                    <Icon name='trash' />
                    Move to trash…
                </DropdownMenu.Item>
            )}
        </>
    )
}



interface TrashPanelProps {
    file:         SampleFile
    confirmation: Confirmation
}



function TrashPanel({ file, confirmation }: TrashPanelProps) {

    const stack = use(PanelStackContext)
    const count = file.usedBy.length

    let label = `Breaks ${count} things that use it`

    if (count === 1)
        label = 'Breaks 1 thing that uses it'

    return (
        <PlaygroundConfirmPanel confirmation={confirmation}>
            {count > 0 && (
                <Button size='sm' variant='minimal' endIcon='chevron-right'
                    className='mt-1 -ml-2.5 self-start'
                    onClick={() => stack.push(<UsedByPanel file={file} />)}
                >
                    {label}
                </Button>
            )}
        </PlaygroundConfirmPanel>
    )
}



function UsedByPanel({ file }: { file: SampleFile }) {
    return (
        <Panel title={`Uses “${file.name}”`}>
            <ul className='flex flex-col pb-1'>
                {file.usedBy.map(({ name, type }) => (
                    <li key={name} className='flex h-8 items-center gap-2 px-2 text-sm'>
                        <ResourceIcon type={type} />
                        <span className='min-w-0 truncate'>{name}</span>
                    </li>
                ))}
            </ul>
        </Panel>
    )
}



const RenameSchema = z.object({
    name: z.string().trim().min(1, 'Name it'),
})



function RenamePanel({ file, onRename }: Pick<Props, 'file' | 'onRename'>) {

    const settings  = use(SettingsContext)
    const stack     = use(PanelStackContext)
    const { close } = use(StackedContext)

    const form = useForm({
        resolver:      zodResolver(RenameSchema),
        defaultValues: { name: file.name },
    })

    const { errors, isSubmitting } = form.formState

    async function handleSubmit({ name }: z.infer<typeof RenameSchema>) {
        try {
            await sendRequest(settings)

            close()
            onRename(name)
        }
        catch (error) {
            form.setError('root', { message: (error as Error).message })
        }
    }

    return (
        <Panel title='Rename' className='w-72'>
            <Form.Root {...form}>
                <form className='flex flex-col p-2 pt-1' onSubmit={form.handleSubmit(handleSubmit)}>
                    <Form.Field
                        control={form.control}
                        name='name'
                        render={({ field }) => (
                            <Form.Item>
                                <Form.Control>
                                    <Input autoFocus size='sm' aria-label='Name'
                                        onFocus={event => event.target.select()}
                                        {...field}
                                    />
                                </Form.Control>
                                <Form.Message />
                            </Form.Item>
                        )}
                    />
                    {errors.root && <PanelError error={errors.root.message} />}

                    <div className='mt-2 flex justify-end gap-1'>
                        <Button size='sm' variant='minimal' disabled={isSubmitting} onClick={stack.pop}>Cancel</Button>
                        <Button type='submit' size='sm' intent='primary' loading={isSubmitting}>Rename</Button>
                    </div>
                </form>
            </Form.Root>
        </Panel>
    )
}
