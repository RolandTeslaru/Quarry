import { use, useEffect } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { PanelStackContext } from '@quarry/standard-ui/foundations/panelStack'
import { Spinner } from '@quarry/standard-ui/foundations/spinner'
import { PanelError } from '@/components/StackedMenu'
import { ConfirmPanel } from '@/components/StackedMenu/ConfirmPanel'
import { number } from '@/utils/format'
import { ObjectSelectorContext } from '../../sdk/context'
import { SELECT_ALL_LIMIT } from '../../sdk/state'



// Counts, then adds what it counted. Too many slides to a panel that asks.
export function CountingPanel() {

    const [{ total, error }, actions] = ObjectSelectorContext.useStore((s, sdk) => [s.pendingAllSelectionRequest, sdk.actions])

    const stack     = use(PanelStackContext)
    const isCounted = total !== null
    const isTooMany = isCounted && total > SELECT_ALL_LIMIT

    useEffect(() => {
        if (isTooMany)
            stack.push(<TooManyPanel total={total} />)
    }, [stack, isTooMany])

    if (error)
        return (
            <div className='flex w-72 flex-col items-start gap-2 p-3'>
                <PanelError error={error} />
                <Button size='sm' icon='refresh' onClick={actions.selection.selectAll}>Retry</Button>
            </div>
        )

    let label = 'Counting objects…'

    if (isCounted && !isTooMany)
        label = `Adding ${number(total)} objects…`

    return (
        <div role='status' className='flex items-center gap-2 px-3 py-2.5 text-sm whitespace-nowrap'>
            <Spinner className='size-4' />
            {label}
        </div>
    )
}



function TooManyPanel({ total }: { total: number }) {

    const actions = ObjectSelectorContext.useStore((_, sdk) => sdk.actions)

    const limit = number(SELECT_ALL_LIMIT)

    return (
        <ConfirmPanel
            confirmation={{
                title:        'Too many objects',
                description:  `This selection exceeds the ${limit} object limit (${number(total)} objects counted).`,
                approveLabel: `Select first ${limit}`,
                intent:       'danger',
                onApprove:    actions.selection.selectFirst,
            }}
            onCancel={actions.selection.stop}
        />
    )
}
