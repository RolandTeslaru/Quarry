import type { ChangeEvent } from 'react'
import { useFormContext } from 'react-hook-form'
import { Ontology } from '@quarry/shared/domain'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import type { FilterInput } from './index'

import Property = Ontology.Property

interface Props {
    name:  'from' | 'to'
    label: string
    type:  Property.Type
}



export function RangeBound({ name, label, type }: Props) {

    const form = useFormContext<FilterInput>()

    return (
        <Form.Field
            control={form.control}
            name={name}
            render={({ field }) => (
                <Form.Item>
                    <Form.Label>{label}</Form.Label>
                    <Form.Control>
                        <Input
                            type={getInputType(type)}
                            step='any'
                            value={field.value ?? ''}
                            onChange={event => field.onChange(getBound(event, type))}
                        />
                    </Form.Control>
                    <Form.Message />
                </Form.Item>
            )}
        />
    )
}



function getBound({ target }: ChangeEvent<HTMLInputElement>, type: Property.Type) {

    if (!target.value)
        return undefined

    if (type === 'integer' || type === 'double')
        return target.valueAsNumber

    return target.value
}



function getInputType(type: Property.Type) {
    switch (type) {
        case 'date':
            return 'date'

        case 'timestamp':
            return 'datetime-local'

        default:
            return 'number'
    }
}
