import { useFormContext } from 'react-hook-form'
import type { Ontology } from '@quarry/shared/domain'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Select } from '@quarry/standard-ui/foundations/select'
import type { FilterInput } from './index'

interface Props {
    type: Ontology.Property.Type
}



export function OperatorSelect({ type }: Props) {

    const form = useFormContext<FilterInput>()

    const isText   = type === 'string'
    const hasRange = type !== 'string' && type !== 'boolean'

    return (
        <Form.Field
            control={form.control}
            name='operator'
            render={({ field }) => (
                <Form.Item className='shrink-0'>
                    <Select.Root value={field.value} onValueChange={field.onChange}>
                        <Form.Control>
                            <Select.Trigger size='xs' aria-label='Condition'>
                                <Select.Value />
                            </Select.Trigger>
                        </Form.Control>
                        <Select.Content size='sm'>
                            <Select.Item value='in'>Is any of</Select.Item>
                            {isText && <Select.Item value='contains'>Contains</Select.Item>}
                            {hasRange && <Select.Item value='range'>Is in range</Select.Item>}
                            <Select.Item value='present'>Is present</Select.Item>
                            <Select.Item value='missing'>Is missing</Select.Item>
                        </Select.Content>
                    </Select.Root>
                    <Form.Message />
                </Form.Item>
            )}
        />
    )
}
