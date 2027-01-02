import { use, useState, type MouseEvent, type ReactNode } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { PanelStackContext } from '@quarry/standard-ui/foundations/panelStack'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Panel, PanelError, StackedContext } from '.'

// A question with its answer.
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

    // Whether a second click right after the first is ignored.
    guardsClicks?: boolean

    // Until what it does is known.
    disabled?: boolean

    // Left off when `onApprove` reports its own failure.
    showsError?: boolean

    // Goes back a panel, unless there's nothing to go back to.
    onCancel?: () => void

    // More about what it does, under the description.
    children?: ReactNode
}



// A panel that asks before something happens, and waits until it has.
export function ConfirmPanel(props: Props) {

    const { confirmation, guardsClicks = true, disabled, showsError = true, onCancel, children } = props

    const { title, description, approveLabel, intent, onApprove } = confirmation

    const stack     = use(PanelStackContext)
    const { close } = use(StackedContext)

    const [openedAt]            = useState(() => performance.now())
    const [pending, setPending] = useState(false)
    const [error, setError]     = useState<unknown>()

    const handleCancel = onCancel ?? stack.pop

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
        <Panel onBack={handleCancel}>
            <div className='flex min-h-0 flex-col overflow-x-hidden overflow-y-auto p-2'>
                <div className='flex gap-3 p-1'>
                    <Sign intent={intent} />
                    <div className='flex min-w-0 flex-1 flex-col'>
                        <h3 className='text-sm font-medium wrap-anywhere'>{title}</h3>
                        <p className='type-secondary mt-1'>{description}</p>
                        {children}
                        {showsError && <PanelError error={error} />}
                    </div>
                </div>

                <div className='mt-2 flex justify-end gap-1'>
                    <Button size='sm' variant='minimal' disabled={pending} onClick={handleCancel}>Cancel</Button>
                    <Button size='sm' intent={intent} disabled={disabled} loading={pending} onClick={handleApprove}>
                        {approveLabel}
                    </Button>
                </div>
            </div>
        </Panel>
    )
}



// The dialog's pulsing sign, smaller.
function Sign({ intent }: Pick<Confirmation, 'intent'>) {
    return (
        <div className='relative m-1.5 size-10 shrink-0'>
            <Icon name='warning-sign' size={40} filled className={ICON_COLORS[intent]} />
            <Icon name='warning-sign' size={40} filled className={cn('absolute inset-0 animate-ping', ICON_COLORS[intent])} />
        </div>
    )
}
