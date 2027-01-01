import type { ReactElement } from 'react'
import { ObjectTypePickerDropdown } from '../../ObjectTypePickerDropdown'
import { ObjectFiltersContext } from '../sdk/context'
import { useFilterableObjectTypes } from '../sdk/useFilterableObjectTypes'

interface Props {
    side:     'top' | 'left' | 'right'
    children: ReactElement
}



export function TypePicker({ side, children }: Props) {

    const rids = ObjectFiltersContext.useStore(s => s.selectors.objectTypeRids(s))

    const [count, actions] = ObjectFiltersContext.useStore((s, sdk) => [s.filters.length, sdk.actions])

    const available = new Set(useFilterableObjectTypes().data)

    let changeNotice: string | undefined

    if (count > 1)
        changeNotice = 'Changing the object types will clear the property filters.'

    return (
        <ObjectTypePickerDropdown
            multiple
            side={side}
            value={rids}
            include={rid => available.has(rid)}
            changeNotice={changeNotice}
            onChange={actions.setObjectTypes}
        >
            {children}
        </ObjectTypePickerDropdown>
    )
}
