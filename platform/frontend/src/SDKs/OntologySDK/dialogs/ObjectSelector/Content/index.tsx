import { Dialog } from '@quarry/standard-ui/foundations/dialog'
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

    return (
        // Another tab or search starts from the top.
        <Dialog.Body key={JSON.stringify([currentTab, views.selected, request])} className='flex-1'>
            <ErrorNotice error={conditionError} />

            {!showsObjects && <ConditionSummary />}
            {showsObjects && currentTab === 'all' && !conditionError && <AllObjects viewOptions={viewOptions} />}
            {showsObjects && currentTab === 'selected' && <SelectedObjects viewOptions={viewOptions} />}
        </Dialog.Body>
    )
}
