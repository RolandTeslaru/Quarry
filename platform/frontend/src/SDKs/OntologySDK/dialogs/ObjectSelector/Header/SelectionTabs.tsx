import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { number } from '@/utils/format'
import { ObjectSelectorContext } from '../sdk/context'
import type { Tab } from '../sdk/state'



// All the objects, or only the ticked ones.
export function SelectionTabs() {

    const [currentTab, count, actions] = ObjectSelectorContext.useStore((s, sdk) => [s.currentTab, s.chosen.size, sdk.actions])

    return (
        <Tabs.Root value={currentTab} onValueChange={next => actions.view.setTab(next as Tab)} className='shrink-0'>
            <Tabs.List variant='underline' aria-label='Objects' className='px-1'>
                <Tabs.Trigger value='all' className='h-11'>All</Tabs.Trigger>
                <Tabs.Trigger value='selected' className='h-11 tabular-nums'>
                    Selected ({number(count)})
                </Tabs.Trigger>
            </Tabs.List>
        </Tabs.Root>
    )
}
