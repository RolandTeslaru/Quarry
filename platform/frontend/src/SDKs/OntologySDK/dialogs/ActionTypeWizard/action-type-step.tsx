import { Form } from '@quarry/standard-ui/foundations/form'
import type { Ontology } from '@quarry/shared/domain'
import { ChoiceList } from '../../ui/ChoiceList'
import { ObjectTypePicker } from '../../ui/ObjectTypePicker'
import { KINDS, type ActionTypeForm, type Kind } from './constants'

interface Props {
    form:               ActionTypeForm
    onSelectObjectType: (rid: Ontology.ObjectType.Rid) => Promise<void>
    onSelectKind:       (kind: Kind) => void
}

/** The object type it changes, then what it does to its objects: one of the four kinds, as a list of choices. */
export function ActionTypeStep({ form, onSelectObjectType, onSelectKind }: Props) {
    return (
        <>
            <Form.Field control={form.control} name='objectTypeRid' render={({ field }) => (
                <Form.Item>
                    <Form.Label help='The kind of object this action creates, changes or deletes.'>Object type</Form.Label>
                    <Form.Control>
                        <ObjectTypePicker
                            value={field.value ?? ''}
                            onChange={onSelectObjectType}
                        />
                    </Form.Control>
                    <Form.Message />
                </Form.Item>
            )} />

            <Form.Field control={form.control} name='kind' render={({ field }) => (
                <Form.Item>
                    <Form.Label>Object action</Form.Label>
                    <Form.Control>
                        <ChoiceList value={field.value} choices={KINDS} onChange={onSelectKind} />
                    </Form.Control>
                    <Form.Message />
                </Form.Item>
            )} />
        </>
    )
}
