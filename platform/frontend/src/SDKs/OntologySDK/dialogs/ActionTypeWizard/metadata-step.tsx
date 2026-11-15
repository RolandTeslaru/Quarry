import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { Textarea } from '@quarry/standard-ui/foundations/textarea'
import { ObjectTypeUiPicker } from '../../ui/ObjectTypeUiPicker'
import { ACTION_TYPE_ICONS, type ActionTypeForm } from './constants'

interface Props {
    form:     ActionTypeForm
    onRename: (name: string) => void
}

/** Its icon and name, what code calls it, and a description to find it by. */
export function MetadataStep({ form, onRename }: Props) {
    return (
        <>
            <div className='grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3'>
                <Form.Field control={form.control} name='ui' render={({ field }) => (
                    <Form.Item>
                        <Form.Label>Icon</Form.Label>
                        <ObjectTypeUiPicker value={field.value} onChange={field.onChange} icons={ACTION_TYPE_ICONS} />
                    </Form.Item>
                )} />

                <Form.Field control={form.control} name='name' render={({ field }) => (
                    <Form.Item>
                        <Form.Label>Action type name</Form.Label>
                        <Form.Control>
                            <Input
                                {...field}
                                onChange={event => onRename(event.target.value)}
                                autoFocus
                                placeholder='Modify Supplier'
                            />
                        </Form.Control>
                        <Form.Message />
                    </Form.Item>
                )} />
            </div>

            <Form.Field control={form.control} name='apiName' render={({ field }) => (
                <Form.Item>
                    <Form.Label>API name</Form.Label>
                    <Form.Description>What code calls it: camelCase, a verb first, unique in the ontology.</Form.Description>
                    <Form.Control>
                        <Input {...field} placeholder='modifySupplier' />
                    </Form.Control>
                    <Form.Message />
                </Form.Item>
            )} />

            <Form.Field control={form.control} name='description' render={({ field }) => (
                <Form.Item>
                    <Form.Label>Description</Form.Label>
                    <Form.Control>
                        <Textarea {...field} value={field.value ?? ''} placeholder='Optional' />
                    </Form.Control>
                    <Form.Message />
                </Form.Item>
            )} />
        </>
    )
}
