import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Form } from '@quarry/standard-ui/foundations/form'
import { PropertyTypeIcon } from '../../../PropertyTypeIcon'
import { ObjectFiltersContext } from '../../sdk/context'
import { OperatorSelect } from './OperatorSelect'
import { RangeBound } from './RangeBound'
import { TextToMatch } from './TextToMatch'
import { ValueList } from './ValueList'

import Filter = Ontology.Query.Filter

export type FilterInput = z.input<typeof Filter.Schema>

interface Props {
    position:   number
    objectType: Ontology.ObjectType
    property:   Ontology.Property.ApiName
    onBack?:    () => void
    onClose:    () => void
}



export function PropertyPanel({ position, objectType, property, onBack, onClose }: Props) {

    const [existing, actions] = ObjectFiltersContext.useStore((s, sdk) => [s.filters[position], sdk.actions])

    const { rid, properties }   = objectType
    const { type, displayName } = properties[property]

    const form = useForm<FilterInput, unknown, Filter>({
        resolver:      zodResolver(Filter.Schema),
        defaultValues: existing ?? {
            type:          'property',
            objectTypeRid: rid,
            property,
            operator:      'in',
            values:        [],
        },
    })

    const operator = form.watch('operator')

    const incomplete = isIncomplete(form.watch())

    function handleApply(filter: Filter) {
        onClose()
        actions.set(position, filter)
    }

    return (
        <Form.Root {...form}>
            <form
                onSubmit={form.handleSubmit(handleApply)}
                className='flex min-h-0 w-80 max-w-full flex-col gap-2 px-3 py-2'
            >
                <header className='flex shrink-0 items-center gap-2'>
                    {onBack && (
                        <Button
                            variant='minimal'
                            size='icon-xs'
                            icon='chevron-left'
                            aria-label='Back'
                            className='-ml-1'
                            onClick={onBack}
                        />
                    )}
                    <PropertyTypeIcon type={type} />
                    <h3 className='min-w-0 flex-1 text-sm leading-4 font-medium wrap-anywhere'>
                        {displayName}
                    </h3>
                    <OperatorSelect type={type} />
                </header>

                {operator === 'in' && <ValueList position={position} property={property} />}

                {operator === 'contains' && <TextToMatch />}

                {operator === 'range' && (
                    <>
                        <RangeBound name='from' label='From (inclusive)' type={type} />
                        <RangeBound name='to' label='To (exclusive)' type={type} />
                    </>
                )}

                <footer className='flex shrink-0 justify-end gap-1'>
                    <Button variant='minimal' onClick={onClose}>Cancel</Button>
                    <Button type='submit' intent='primary' disabled={incomplete}>Apply</Button>
                </footer>
            </form>
        </Form.Root>
    )
}



// The form keeps what was typed for other operators, so only the chosen one's fields count.
function isIncomplete(input: FilterInput): boolean {

    if (input.type !== 'property')
        return false

    switch (input.operator) {
        case 'in':
            return !input.values || input.values.length === 0

        case 'contains':
            return !input.value

        case 'range':
            return input.from === undefined && input.to === undefined

        default:
            return false
    }
}
