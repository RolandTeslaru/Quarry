import { Dialog } from '@quarry/standard-ui/foundations/dialog'
import { cn } from '@quarry/standard-ui/utils/cn'
import { ErrorNotice } from '@/components/ErrorNotice'
import type { ViewOptionsState } from '@/hooks/useViewOptions'
import { ObjectSelectorContext } from '../sdk/context'
import { AllObjects } from './AllObjects'
import { ConditionSummary } from './ConditionSummary'
import { SelectedObjects } from './SelectedObjects'

interface Props {
    viewOptions: ViewOptionsState
}



export function Content({ viewOptions }: Props) {

    const [currentTab, views, request, showsObjects, conditionError] = ObjectSelectorContext.useStore(s => [
        s.currentTab,
        s.views,
        s.selectors.searchRequest(s),
        s.selectors.showsObjects(s),
        s.condition.error,
    ])

    const isSelected = currentTab === 'selected'

    // Another search starts from the top.
    return (
        <>
            {/* Hidden on the Selected tab, not removed: all its rows would be drawn again on the way back. */}
            <Dialog.Body key={JSON.stringify(['all', request])} className={cn('flex-1', isSelected && 'hidden')}>
                <ErrorNotice error={conditionError} />

                {!showsObjects && <ConditionSummary />}
                {showsObjects && !conditionError && <AllObjects viewOptions={viewOptions} />}
            </Dialog.Body>

            {isSelected && (
                <Dialog.Body key={JSON.stringify(['selected', views.selected])} className='flex-1'>
                    <SelectedObjects viewOptions={viewOptions} />
                </Dialog.Body>
            )}
        </>
    )
}
