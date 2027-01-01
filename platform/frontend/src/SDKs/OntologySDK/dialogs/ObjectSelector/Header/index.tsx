import { Button } from '@quarry/standard-ui/foundations/button'
import { Dialog } from '@quarry/standard-ui/foundations/dialog'
import { Separator } from '@quarry/standard-ui/foundations/separator'
import { ViewOptions } from '@/components/ViewOptions'
import type { ViewOptionsState } from '@/hooks/useViewOptions'
import { IndexationNotice } from '@/SDKs/OntologySDK/ui/IndexationStatus'
import { ObjectSelectorContext } from '../sdk/context'
import { ConditionSelect } from './ConditionSelect'
import { SearchBox } from './SearchBox'
import { SelectAll } from './SelectAll'
import { SelectionTabs } from './SelectionTabs'

interface Props {
    viewOptions: ViewOptionsState
}



export function Header({ viewOptions }: Props) {

    const [
        options,
        multiple,
        currentTab,
        canChoose,
        showsObjects,
        objectTypeRid,
        detailsOpen,
        actions,
    ] = ObjectSelectorContext.useStore((s, sdk) => [
        s.options,
        s.multiple,
        s.currentTab,
        s.selectors.canChoose(s),
        s.selectors.showsObjects(s),
        s.selectors.objectTypeRid(s),
        s.detailsOpen,
        sdk.actions,
    ])

    const canSelectMany = multiple && canChoose

    let title = 'Select Objects'

    if (!multiple)
        title = 'Select Object'

    let detailsLabel = 'Show object details'

    if (detailsOpen)
        detailsLabel = 'Hide object details'

    return (
        <Dialog.Header className='border-b px-2! py-0!'>
            <div className='flex items-center gap-2 @max-[40rem]:flex-col @max-[40rem]:items-stretch @max-[40rem]:gap-0'>
                <div className='flex h-11 flex-1 items-center gap-2 @max-[40rem]:flex-none'>
                    <Dialog.Title className='mr-auto shrink-0 px-1 text-sm'>{title}</Dialog.Title>

                    {canSelectMany && <SelectionTabs />}
                </div>

                {canSelectMany && (
                    <Separator orientation='vertical' className='h-5! @max-[40rem]:hidden' />
                )}

                <div className='flex min-h-11 min-w-0 items-center justify-end gap-2 @max-[40rem]:py-2'>
                    {options.conditions && (
                        <ConditionSelect conditions={options.conditions} property={options.property} />
                    )}
                    {canSelectMany && <SelectAll />}
                    <ViewOptions {...viewOptions} />
                    {showsObjects && <SearchBox />}
                    <Button
                        variant='minimal'
                        active={detailsOpen}
                        icon='panel-stats'
                        aria-label={detailsLabel}
                        aria-pressed={detailsOpen}
                        onClick={actions.details.toggle}
                    />
                </div>
            </div>
            <Dialog.Description className='sr-only'>
                Click an object to inspect its properties.
            </Dialog.Description>
            {currentTab === 'all' && objectTypeRid && (
                <IndexationNotice objectTypeRid={objectTypeRid} />
            )}
        </Dialog.Header>
    )
}
