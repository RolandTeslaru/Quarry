import { Button } from '@quarry/standard-ui/foundations/button'
import { StackedPopover } from '@/components/StackedMenu'
import { ObjectSelectorContext } from '../../sdk/context'
import { CountingPanel } from './CountingPanel'



// Ticks everything that matches, once it's counted. On the Selected tab, unticks everything.
export function SelectAll() {

    const [currentTab, count, pending, actions] = ObjectSelectorContext.useStore((s, sdk) => [
        s.currentTab,
        s.chosen.size,
        s.pendingAllSelectionRequest.pending,
        sdk.actions,
    ])

    const { clear, selectAll, stop } = actions.selection

    if (currentTab === 'selected')
        return <Button size='sm' disabled={!count} onClick={clear}>Remove all</Button>

    function handleOpenChange(open: boolean) {
        if (open)
            void selectAll()
        else
            stop()
    }

    return (
        <StackedPopover
            open={pending}
            onOpenChange={handleOpenChange}
            align='center'
            trigger={<Button size='sm'>Select all</Button>}
        >
            <CountingPanel />
        </StackedPopover>
    )
}
