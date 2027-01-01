import { useState, type ReactElement } from 'react'
import { PanelStack } from '@quarry/standard-ui/foundations/panelStack'
import { Popover } from '@quarry/standard-ui/foundations/popover'
import { ObjectFiltersContext } from '../sdk/context'
import { LinkedToPanel } from './LinkedToPanel'
import { PropertyList, type KeyProperties } from './PropertyList'
import { PropertyPanel } from './PropertyPanel'
import { TypePicker } from './TypePicker'

const SIDE_OFFSET = {
    top:   1,
    left:  10,
    right: 10,
}

interface Props {
    // Among the user's own filters: the one to edit, or one after the last to add a new one.
    position:       number
    side?:          'top' | 'left' | 'right'
    allowLinkedTo?: boolean

    // Properties that are filtered some other way.
    keyProperties?: KeyProperties
    children:       ReactElement
}



export function FilterDropdown({ position, side = 'top', allowLinkedTo, keyProperties, children }: Props) {

    const [filter, objectTypeRid] = ObjectFiltersContext.useStore(s => [
        s.filters[position],
        s.selectors.objectTypeRid(s),
    ])

    const [, [{ data: objectType }]] = ObjectFiltersContext.useWith(
        () => null,
        query => [query.objectType.get(objectTypeRid)],
    )

    const [open, setOpen] = useState(false)

    // The object types come first, and the other filters need exactly one of them.
    if (!objectTypeRid || (filter && filter.type === 'objectType'))
        return <TypePicker side={side}>{children}</TypePicker>

    function handleClose() {
        setOpen(false)
    }

    const panel = {
        position,
        onClose: handleClose,
    }

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger asChild disabled={!objectType}>{children}</Popover.Trigger>
            <Popover.Content
                side={side}
                sideOffset={SIDE_OFFSET[side]}
                collisionPadding={12}
                className='w-max p-0'
                // A filter can open a dialog to choose objects in, which takes the focus.
                onFocusOutside={event => event.preventDefault()}
            >
                <PanelStack width='auto' className='max-h-[min(28rem,80vh)] max-w-[calc(100vw-1.5rem)] rounded-[inherit]'>
                    {/* A new filter starts by choosing what to filter by. An existing one opens on its own panel. */}
                    {objectType && !filter && (
                        <PropertyList
                            {...panel}
                            objectType={objectType}
                            allowLinkedTo={allowLinkedTo}
                            keyProperties={keyProperties}
                        />
                    )}
                    {objectType && filter && filter.type === 'property' && (
                        <PropertyPanel {...panel} objectType={objectType} property={filter.property} />
                    )}
                    {filter && filter.type === 'linkedTo' && <LinkedToPanel {...panel} objectTypeRid={objectTypeRid} />}
                </PanelStack>
            </Popover.Content>
        </Popover.Root>
    )
}
