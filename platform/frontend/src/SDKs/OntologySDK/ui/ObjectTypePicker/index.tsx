import { useState, type ComponentProps, type ReactElement } from 'react'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Popover } from '@quarry/standard-ui/foundations/popover'
import { selectTriggerClasses } from '@quarry/standard-ui/foundations/select'
import { Icon } from '@quarry/standard-ui/icons'
import type { Ontology } from '@quarry/shared/domain'
import { number } from '@/utils/format'
import { OntologySDK } from '../../sdk'
import { InitializationStatus } from '../InitializationStatus'
import { ObjectTypeIcon } from '../OntologyIcons'
import { ObjectTypeBrowser } from './browser'

type Rid = Ontology.ObjectType.Rid

interface Single {
    multiple?: false
    value:     string
    onChange:  (rid: Rid) => void
}

interface Multiple {
    multiple:      true
    value:         readonly Rid[]
    onChange:      (rids: Rid[]) => void
    changeNotice?: string
    children?:     ReactElement
}

interface TriggerProps extends Pick<ComponentProps<typeof Popover.Trigger>, 'id' | 'aria-label' | 'disabled'> {
    placeholder?: string
    side?:        ComponentProps<typeof Popover.Content>['side']
    include?:     (rid: Rid) => boolean
}

type Props = (Single | Multiple) & TriggerProps



export function ObjectTypePicker(props: Props) {

    const [open, setOpen] = useState(false)

    function close() {
        setOpen(false)
    }

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <PickerTrigger {...props} />

            <Popover.Content
                side={props.side}
                sideOffset={props.side === 'left' || props.side === 'right' ? 10 : 1}
                collisionPadding={12}
                className='flex h-96 max-h-(--radix-popover-content-available-height)
                    w-xl max-w-[calc(100vw-2rem)] flex-col p-0'
            >
                <PickerContent picker={props} close={close} />
            </Popover.Content>
        </Popover.Root>
    )
}



function PickerTrigger(props: Props) {

    if (props.multiple && props.children)
        return <Popover.Trigger asChild>{props.children}</Popover.Trigger>

    return (
        <Popover.Trigger
            id={props.id}
            disabled={props.disabled}
            aria-label={props['aria-label']}
            type='button'
            data-size='default'
            className={selectTriggerClasses()}
        >
            {props.multiple ? (
                <span className='truncate'>
                    {props.value.length
                        ? `${number(props.value.length)} selected`
                        : props.placeholder ?? 'Select object types…'}
                </span>
            ) : (
                <SelectedValue value={props.value} placeholder={props.placeholder ?? 'Select object type…'} />
            )}
            <Icon name='chevron-down' className='size-4 opacity-50' />
        </Popover.Trigger>
    )
}

interface ContentProps {
    picker: Props
    close:  () => void
}



function PickerContent({ picker, close }: ContentProps) {

    const [chosen, setChosen] = useState(() => new Set<Rid>(picker.multiple ? picker.value : []))

    const changed = picker.multiple && (
        chosen.size !== picker.value.length || picker.value.some(rid => !chosen.has(rid))
    )

    function choose(rid: Rid) {
        if (!picker.multiple) {
            picker.onChange(rid)
            close()
            return
        }

        const next = new Set(chosen)

        if (next.has(rid))
            next.delete(rid)
        else
            next.add(rid)

        setChosen(next)
    }

    function apply() {
        if (picker.multiple)
            picker.onChange([...chosen])

        close()
    }

    return (
        <>
            <ObjectTypeBrowser
                value={picker.multiple ? chosen : picker.value}
                include={picker.include}
                onChoose={choose}
            />

            {picker.multiple && (
                <div className='flex shrink-0 items-center justify-end gap-2 border-t p-2'>
                    {changed && picker.changeNotice && (
                        <span className='mr-auto type-secondary'>{picker.changeNotice}</span>
                    )}
                    <Button size='sm' variant='minimal' onClick={close}>Cancel</Button>
                    <Button size='sm' intent='primary' disabled={!changed} onClick={apply}>
                        Apply ({number(chosen.size)})
                    </Button>
                </div>
            )}
        </>
    )
}



interface SelectedValueProps {
    value:       string
    placeholder: string
}



function SelectedValue({ value, placeholder }: SelectedValueProps) {

    const selectedRid = value === '' ? null : value as Rid

    const [, [selected]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType(selectedRid)],
    )

    const objectType = selected.data

    if (!objectType)
        return <span className='truncate text-muted-foreground'>{placeholder}</span>

    return (
        <span className='flex min-w-0 items-center gap-2'>
            <ObjectTypeIcon ui={objectType.ui} size={18} />
            <span className='truncate'>{objectType.name}</span>
            <InitializationStatus status={objectType.initialization} />
        </span>
    )
}
