import { use, useState, type MouseEvent, type ReactNode } from 'react'
import { AlertDialog } from '@quarry/standard-ui/foundations/alertDialog'
import { Button } from '@quarry/standard-ui/foundations/button'
import { PanelStackContext } from '@quarry/standard-ui/foundations/panelStack'
import { Icon } from '@quarry/standard-ui/icons'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { cn } from '@quarry/standard-ui/utils/cn'
import { SettingsContext } from './settings'
import { Panel, PanelError, StackedContext } from './stacked-menu'

// A question with its answer. Written once, it can be asked in a panel or in a dialog.
export interface Confirmation {
    title:        string
    description:  string
    approveLabel: string
    intent:       'danger' | 'warning'
    onApprove:    () => Promise<void>
}

const ICON_COLORS = {
    danger:  'text-destructive!',
    warning: 'text-yellow-400!',
}

// A second click this soon was meant for the item that opened the panel.
const DOUBLE_CLICK_TIME = 400

interface Props {
    confirmation: Confirmation

    // More about what it does, under the description.
    children?: ReactNode
}



export function ConfirmPanel({ confirmation, children }: Props) {

    const { title, description, approveLabel, intent, onApprove } = confirmation

    const stack            = use(PanelStackContext)
    const { close }        = use(StackedContext)
    const { guardsClicks } = use(SettingsContext)

    const [openedAt]            = useState(() => performance.now())
    const [pending, setPending] = useState(false)
    const [error, setError]     = useState<unknown>()

    async function handleApprove(event: MouseEvent) {
        if (guardsClicks && event.timeStamp - openedAt < DOUBLE_CLICK_TIME)
            return

        setPending(true)
        setError(undefined)

        try {
            await onApprove()
            close()
        }
        catch (error) {
            setError(error)
            setPending(false)
        }
    }

    return (
        <Panel>
            <div className='flex min-h-0 flex-col overflow-x-hidden overflow-y-auto p-2'>
                <div className='flex gap-3 p-1'>
                    <Sign intent={intent} />
                    <div className='flex min-w-0 flex-1 flex-col'>
                        <h3 className='text-sm font-medium wrap-anywhere'>{title}</h3>
                        <p className='type-secondary mt-1'>{description}</p>
                        {children}
                        <PanelError error={error} />
                    </div>
                </div>

                <div className='mt-2 flex justify-end gap-1'>
                    <Button size='sm' variant='minimal' disabled={pending} onClick={stack.pop}>Cancel</Button>
                    <Button size='sm' intent={intent} loading={pending} onClick={handleApprove}>{approveLabel}</Button>
                </div>
            </div>
        </Panel>
    )
}



// The dialog's pulsing sign, smaller.
function Sign({ intent }: Pick<Confirmation, 'intent'>) {
    return (
        <div className='relative m-1.5 size-10 shrink-0'>
            <Icon name='warning-sign' size={40} className={ICON_COLORS[intent]} />
            <Icon name='warning-sign' size={40} className={cn('absolute inset-0 animate-ping', ICON_COLORS[intent])} />
        </div>
    )
}



// The same question the way the app asks it today, to compare.
export function openConfirmDialog({ title, description, approveLabel, intent, onApprove }: Confirmation) {

    function handleApprove() {
        onApprove().catch((error: Error) => NotificationSDK.toast.error(error.message))
    }

    DialogSDK.actions.push('ui-playground-confirmation', dialog => (
        <DialogSDK.AlertTemplate {...dialog} type={intent} className='w-[min(560px,calc(100vw-32px))]'
            approveLabel={approveLabel}
            onApprove={handleApprove}
        >
            <AlertDialog.Title>{title}</AlertDialog.Title>
            <AlertDialog.Description>{description}</AlertDialog.Description>
        </DialogSDK.AlertTemplate>
    ))
}
