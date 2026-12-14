import { useFormContext } from 'react-hook-form'
import { Ontology } from '@quarry/shared/domain'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Select } from '@quarry/standard-ui/foundations/select'
import { PropertyTypeIcon } from '../PropertyTypeIcon'
import type { PropertiesInput } from './form'

const ROLES = {
    primaryKey: {
        label: 'Primary key',
        help:  'A unique text or integer value that identifies each object.',
    },
    titleProperty: {
        label: 'Title',
        help:  'The name shown for each object in lists, links and search.',
    },
}



export function PropertyRoleFields() {

    const form = useFormContext<PropertiesInput>()
    const rows = form.watch('properties')

    const { isSubmitting } = form.formState

    return (
        <div className='grid grid-cols-2 gap-3'>
            {Object.entries(ROLES).map(([name, role]) => (
                <Form.Field key={name} control={form.control} name={name} render={({ field }) => (
                    <Form.Item className='min-w-0'>
                        <Form.Label help={role.help}>{role.label}</Form.Label>
                        <Select.Root
                            value={field.value}
                            onValueChange={field.onChange}
                            disabled={isSubmitting || !rows.length}
                        >
                            <Form.Control>
                                <Select.Trigger>
                                    <Select.Value placeholder='Select a property…' />
                                </Select.Trigger>
                            </Form.Control>
                            <Select.Content>
                                {rows.map(row => {
                                    if (!row.apiName)
                                        return null

                                    if (name === 'primaryKey' && !Ontology.Property.PRIMARY_KEY_TYPES.includes(row.type))
                                        return null

                                    return (
                                        <Select.Item key={row.rowId} value={row.rowId}>
                                            <span className='flex items-center gap-2'>
                                                <PropertyTypeIcon type={row.type} />
                                                {row.displayName}
                                            </span>
                                        </Select.Item>
                                    )
                                })}
                            </Select.Content>
                        </Select.Root>
                        <Form.Message />
                    </Form.Item>
                )} />
            ))}
        </div>
    )
}
