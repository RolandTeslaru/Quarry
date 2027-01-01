import { Dialog } from '@quarry/standard-ui/foundations/dialog'
import { ObjectSelectorContext } from './sdk/context'



export function Footer() {

    const [options, multiple, canConfirm, actions] = ObjectSelectorContext.useStore((s, sdk) => [
        s.options,
        s.multiple,
        s.selectors.canConfirm(s),
        sdk.actions,
    ])

    let label = 'Select objects'

    if (!multiple)
        label = 'Select object'

    if (options.conditions)
        label = 'Apply'

    return (
        <Dialog.Footer className='flex-row items-center justify-end gap-2 border-t p-2!'>
            <Dialog.Cancel>Cancel</Dialog.Cancel>
            <Dialog.Action intent='primary' disabled={!canConfirm} onClick={actions.confirm}>
                {options.actionLabel ?? label}
            </Dialog.Action>
        </Dialog.Footer>
    )
}
