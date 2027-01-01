import { Button } from '@quarry/standard-ui/foundations/button'
import { Separator } from '@quarry/standard-ui/foundations/separator'
import { Tabs } from '@quarry/standard-ui/foundations/tabs'
import { number } from '@/utils/format'
import { LinkTypeSelectorContext } from '../sdk/context'
import type { Tab } from '../sdk/state'
import { DirectionMenu } from './DirectionMenu'



export function Footer() {

    const [options, currentTab, links, canApply, actions] = LinkTypeSelectorContext.useStore((s, sdk) => [
        s.options,
        s.currentTab,
        s.links,
        s.selectors.canApply(s),
        sdk.actions,
    ])

    const count = Object.keys(links).length

    return (
        <footer className='box-content flex h-11 shrink-0 items-center gap-2 border-t px-2'>
            <Tabs.Root value={currentTab} onValueChange={next => actions.setTab(next as Tab)} className='shrink-0'>
                <Tabs.List variant='underline' aria-label='What to show' className='px-1'>
                    <Tabs.Trigger value='all' className='h-11'>All</Tabs.Trigger>
                    <Tabs.Trigger value='selected' className='h-11 tabular-nums'>
                        Selected ({number(count)})
                    </Tabs.Trigger>
                </Tabs.List>
            </Tabs.Root>

            {currentTab === 'all' && (
                <>
                    <Separator orientation='vertical' className='h-4!' />
                    <DirectionMenu />
                </>
            )}

            <Button size='sm' variant='minimal' className='ml-auto' onClick={options.onClose}>Cancel</Button>
            <Button size='sm' intent='primary' disabled={!canApply} onClick={actions.apply}>Apply</Button>
        </footer>
    )
}
