import { useFormContext } from 'react-hook-form'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Ontology } from '@quarry/shared/domain'
import { OntologySDK } from '../../sdk'
import { ChoiceList } from '../../ui/ChoiceList'
import { ObjectTypePickerDropdown, ObjectTypeSelectBox } from '../../ui/ObjectTypePickerDropdown'
import {
    KINDS,
    getMappingRows,
    type FormInput,
    type FormOutput,
    type Kind,
} from './constants'

/** The object type it changes, then what it does to its objects: one of the four kinds, as a list of choices. */
export function ActionTypeStep() {
    const form = useFormContext<FormInput, unknown, FormOutput>()
    const objectTypeRid = form.watch('objectTypeRid') as Ontology.ObjectType.Rid | undefined

    // Only the chosen one, in full: its properties are what the mapping maps.
    const [, [objectTypeRequest]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType.get(objectTypeRid ?? null)],
    )

    const objectType = objectTypeRequest.data

    // Another object type: its own properties to map, and the parameter that picks one of its objects. Placed beside
    // it unless placed already.
    async function selectObjectType(rid: Ontology.ObjectType.Rid) {
        form.setValue('objectTypeRid', rid, { shouldValidate: true })

        const chosen = await OntologySDK.fetch(OntologySDK.query.objectType.get(rid))

        form.setValue('mappings', getMappingRows(chosen, form.getValues('kind')))

        form.setValue('objectParameter', {
            apiName:     Ontology.Naming.getCamelCase(chosen.apiName),
            displayName: chosen.name,
        })

        if (!form.getValues('parentRid'))
            form.setValue('parentRid', chosen.parentRid)
    }

    // Another kind starts the mapping over: what a property can come from depends on it.
    function selectKind(next: Kind) {
        form.setValue('kind', next, { shouldValidate: true })

        if (objectType)
            form.setValue('mappings', getMappingRows(objectType, next))
    }

    return (
        <>
            <Form.Field control={form.control} name='objectTypeRid' render={({ field }) => (
                <Form.Item>
                    <Form.Label help='The kind of object this action creates, changes or deletes.'>Object type</Form.Label>
                    <Form.Control>
                        <ObjectTypePickerDropdown
                            value={field.value ?? ''}
                            onChange={selectObjectType}
                        >
                            <ObjectTypeSelectBox value={field.value ?? ''} />
                        </ObjectTypePickerDropdown>
                    </Form.Control>
                    <Form.Message />
                </Form.Item>
            )} />

            <Form.Field control={form.control} name='kind' render={({ field }) => (
                <Form.Item>
                    <Form.Label>Object action</Form.Label>
                    <Form.Control>
                        <ChoiceList value={field.value} choices={KINDS} onChange={selectKind} />
                    </Form.Control>
                    <Form.Message />
                </Form.Item>
            )} />
        </>
    )
}
