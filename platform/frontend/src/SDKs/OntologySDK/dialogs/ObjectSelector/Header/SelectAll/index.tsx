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

    if (currentTab === 'selected')
        return <Button size='sm' disabled={!count} onClick={actions.selection.clear}>Remove all</Button>

    function handleOpenChange(open: boolean) {
        if (open)
            void actions.selection.selectAll()
        else
            actions.selection.stop()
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
