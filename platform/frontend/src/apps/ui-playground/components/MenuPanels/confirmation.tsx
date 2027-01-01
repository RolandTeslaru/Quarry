import { use, type ReactNode } from 'react'
import { AlertDialog } from '@quarry/standard-ui/foundations/alertDialog'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'
import { ConfirmPanel, type Confirmation } from '@/components/StackedMenu/ConfirmPanel'
import { SettingsContext } from './settings'

interface Props {
    confirmation: Confirmation
    children?:    ReactNode
}



// The shared panel, with the playground's settings.
export function PlaygroundConfirmPanel({ confirmation, children }: Props) {

    const { guardsClicks } = use(SettingsContext)

    return <ConfirmPanel confirmation={confirmation} guardsClicks={guardsClicks}>{children}</ConfirmPanel>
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
