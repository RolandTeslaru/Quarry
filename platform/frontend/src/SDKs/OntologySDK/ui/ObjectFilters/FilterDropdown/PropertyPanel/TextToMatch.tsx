import { useFormContext } from 'react-hook-form'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import type { FilterInput } from './index'



export function TextToMatch() {

    const form = useFormContext<FilterInput>()

    return (
        <Form.Field
            control={form.control}
            name='value'
            render={({ field }) => (
                <Form.Item>
                    <Form.Control>
                        <Input
                            {...field}
                            size='sm'
                            aria-label='Text to match'
                            placeholder='Text to match…'
                            maxLength={512}
                            value={field.value ?? ''}
                        />
                    </Form.Control>
                    <Form.Message />
                </Form.Item>
            )}
        />
    )
}
