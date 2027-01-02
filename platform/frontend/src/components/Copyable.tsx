import { Button } from '@quarry/standard-ui/foundations/button'
import { NotificationSDK } from '@quarry/standard-ui/SDKs/NotificationSDK'

interface Props {
    value: string
    what:  string
}

/** A RID, truncated, with a button copying it whole. */
export function Copyable({ value, what }: Props) {
    return (
        <span className='flex min-w-0 items-center gap-1'>
            <span className='truncate font-mono text-xs' title={value}>{value}</span>
            <CopyButton value={value} what={what} />
        </span>
    )
}



export function CopyButton({ value, what }: Props) {
    return (
        <Button
            minimal size='icon-xxs' icon='duplicate'
            aria-label={`Copy ${what}`}
            onClick={() => void copyText(value, what)}
        />
    )
}



export async function copyText(value: string, what: string): Promise<void> {
    await navigator.clipboard.writeText(value)

    NotificationSDK.toast.success(`${what} copied`)
}
