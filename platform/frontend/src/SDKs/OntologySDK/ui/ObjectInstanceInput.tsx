import type { ComponentProps } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { selectTriggerClasses } from '@quarry/standard-ui/foundations/select'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { number } from '@/utils/format'
import { OntologySDK } from '../sdk'
import { ObjectPreview } from './ObjectSearch/ObjectPreview'

import OObject = Ontology.Object

interface Single {
    multiple?: false
    value:     OObject.Meta | null
    onChange:  (object: OObject.Meta | null) => void
}

interface Multiple {
    multiple: true
    value:    readonly OObject.Meta[]
    onChange: (objects: OObject.Meta[]) => void
}

type TriggerProps = Pick<
    ComponentProps<'button'>,
    'id' | 'aria-label' | 'aria-invalid' | 'aria-describedby' | 'disabled' | 'onBlur' | 'ref'
>

interface InputProps extends TriggerProps {
    filters?:     Ontology.Quicksearch.Filter[]
    placeholder?: string
    className?:   string
}

type Props = InputProps & (Single | Multiple)



export function ObjectInstanceInput(props: Props) {

    const { filters, placeholder, className, multiple, value, onChange, ...trigger } = props

    const first   = multiple ? value[0] : value
    const typeRid = first && Ontology.Object.getTypeRid(first.rid)

    const [, [types]] = OntologySDK.useWith(
        () => null,
        query => typeRid ? [query.objectType.meta.getMany([typeRid])] : [],
    )

    function open() {
        if (multiple) {
            OntologySDK.dialogs.object.openSelector({
                filters,
                multiple:         true,
                initialSelection: value,
                onSelect:         onChange,
            })
        } else {
            OntologySDK.dialogs.object.openSelector({
                filters,
                multiple:         false,
                initialSelection: value,
                onSelect:         onChange,
            })
        }
    }

    function clear() {
        if (multiple)
            onChange([])
        else
            onChange(null)
    }

    const hint = placeholder ?? (multiple ? 'Select objects…' : 'Select object…')

    return (
        <div className={cn('flex min-w-0 items-center gap-1', className)}>
            <Button
                {...trigger}
                variant='minimal'
                aria-haspopup='dialog'
                className={cn(selectTriggerClasses(), 'min-w-0 flex-1 text-left font-normal')}
                onClick={open}
            >
                {first && typeRid ? (
                    <ObjectPreview item={first} type={types?.data?.[typeRid]} size={18} />
                ) : (
                    <>
                        <Icon name='select' />
                        <span className='flex-1 truncate text-muted-foreground'>{hint}</span>
                    </>
                )}
                {multiple && value.length > 1 && (
                    <span className='type-secondary tabular-nums'>+{number(value.length - 1)}</span>
                )}
                <Icon name='chevron-down' className='opacity-50' />
            </Button>
            {first && (
                <Button
                    size='icon-sm'
                    variant='minimal'
                    icon='cross'
                    disabled={props.disabled}
                    aria-label='Clear selection'
                    onClick={clear}
                />
            )}
        </div>
    )
}
