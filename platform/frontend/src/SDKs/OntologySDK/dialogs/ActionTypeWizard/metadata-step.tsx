import { useFormContext } from 'react-hook-form'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { Textarea } from '@quarry/standard-ui/foundations/textarea'
import { Ontology } from '@quarry/shared/domain'
import { ActionTypeIcon } from '../../ui/OntologyIcons'
import { ObjectTypeUiPicker } from '../../ui/ObjectTypeUiPicker'
import { ACTION_TYPE_ICONS, type FormInput, type FormOutput } from './constants'

/** Its icon and name, what code calls it, and a description to find it by. */
export function MetadataStep() {
    const form = useFormContext<FormInput, unknown, FormOutput>()

    // The API name follows the name while it's still what the name suggested.
    function rename(name: string) {
        const previous = form.getValues('name')

        form.setValue('name', name, { shouldDirty: true, shouldValidate: true })

        if (form.getValues('apiName') === Ontology.Naming.getCamelCase(previous))
            form.setValue('apiName', Ontology.Naming.getCamelCase(name), { shouldValidate: true })
    }

    return (
        <>
            <div className='grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3'>
                <Form.Field control={form.control} name='ui' render={({ field }) => (
                    <Form.Item>
                        <Form.Label>Icon</Form.Label>
                        <ObjectTypeUiPicker
                            value={field.value}
                            onChange={field.onChange}
                            icons={ACTION_TYPE_ICONS}
                            preview={ActionTypeIcon}
                        />
                    </Form.Item>
                )} />

                <Form.Field control={form.control} name='name' render={({ field }) => (
                    <Form.Item>
                        <Form.Label help='What people see on the button and the form that runs it: “Change company status”.'>Action type name</Form.Label>
                        <Form.Control>
                            <Input
                                {...field}
                                onChange={event => rename(event.target.value)}
                                autoFocus
                            />
                        </Form.Control>
                        <Form.Message />
                    </Form.Item>
                )} />
            </div>

            <Form.Field control={form.control} name='apiName' render={({ field }) => (
                <Form.Item>
                    <Form.Label help='How code runs it: changeCompanyStatus. A verb first, starting lowercase, unique in the ontology. Changing it later breaks the code that uses it.'>API name</Form.Label>
                    <Form.Control>
                        <Input {...field} />
                    </Form.Control>
                    <Form.Message />
                </Form.Item>
            )} />

            <Form.Field control={form.control} name='description' render={({ field }) => (
                <Form.Item>
                    <Form.Label>Description</Form.Label>
                    <Form.Control>
                        <Textarea {...field} placeholder='Optional' />
                    </Form.Control>
                    <Form.Message />
                </Form.Item>
            )} />
        </>
    )
}
