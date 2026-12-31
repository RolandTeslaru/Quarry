import { useState, type ReactElement } from 'react'
import type { Ontology } from '@quarry/shared/domain'
import { Popover } from '@quarry/standard-ui/foundations/popover'
import { Content } from './content'
import { PickerContext } from './context'

export { ObjectTypeSelectBox } from './select-box'

type Rid = Ontology.ObjectType.Rid

const SIDE_OFFSET = {
    bottom: 1,
    top:    1,
    left:   10,
    right:  10,
}

// Closes once a type is clicked.
interface Single {
    multiple?: false
    value:     string        // empty until one is chosen
    onChange:  (rid: Rid) => void
}

// Has checkboxes, which are applied together.
interface Multiple {
    multiple: true
    value:    readonly Rid[]
    onChange: (rids: Rid[]) => void
}

type Props = (Single | Multiple) & {
    id?:      string
    side?:    keyof typeof SIDE_OFFSET
    include?: (rid: Rid) => boolean

    // Shown beside Apply once the choice differs.
    changeNotice?: string

    // What opens it.
    children: ReactElement
}



export function ObjectTypePickerDropdown(props: Props) {

    const { id, side = 'bottom', children } = props

    // One value or a list of them: from here on, always a list.
    const value = [props.value].flat() as Rid[]

    const [open, setOpen]     = useState(false)
    const [chosen, setChosen] = useState(value)
    const [tab, setTab]       = useState('all')

    const changed = chosen.length !== value.length || chosen.some(rid => !value.includes(rid))

    // Every opening starts over from the current value, so cancelled ticks are forgotten.
    function handleOpenChange(next: boolean) {
        if (next) {
            setChosen(value)
            setTab('all')
        }

        setOpen(next)
    }

    function handleChoose(rid: Rid) {
        if (!props.multiple) {
            props.onChange(rid)
            setOpen(false)
        }
        else if (chosen.includes(rid))
            setChosen(chosen.filter(item => item !== rid))
        else
            setChosen([...chosen, rid])
    }

    function handleApply() {
        if (props.multiple)
            props.onChange(chosen)

        setOpen(false)
    }

    return (
        <PickerContext
            value={{
                multiple:     props.multiple,
                include:      props.include,
                changeNotice: props.changeNotice,
                chosen,
                changed,
                tab,
                onChoose:     handleChoose,
                onTabChange:  setTab,
                onApply:      handleApply,
                onCancel:     () => setOpen(false),
            }}
        >
            <Popover.Root open={open} onOpenChange={handleOpenChange}>
                <Popover.Trigger asChild id={id}>{children}</Popover.Trigger>

                <Popover.Content
                    side={side}
                    sideOffset={SIDE_OFFSET[side]}
                    collisionPadding={12} className='flex h-96 max-h-(--radix-popover-content-available-height)
                        w-xl max-w-[calc(100vw-2rem)] flex-col p-0'
                >
                    <Content />
                </Popover.Content>
            </Popover.Root>
        </PickerContext>
    )
}
