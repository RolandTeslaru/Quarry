import { useFormContext } from 'react-hook-form'
import { Form } from '@quarry/standard-ui/foundations/form'
import type { Library } from '@quarry/shared/domain'
import { ResourceInput } from '@/SDKs/LibrarySDK/ui/ResourceInput'

interface LocationInput {
    parentRid: string
}



// The last step of the object, link and action type wizards.
export function LocationStep() {

    const form = useFormContext<LocationInput>()

    return (
        <Form.Field control={form.control} name='parentRid' render={({ field }) => (
            <Form.Item>
                <Form.Label help='The project or folder in the Library where it’s kept, beside the data and types it belongs with.'>Location</Form.Label>
                <Form.Control>
                    <ResourceInput
                        value={(field.value as Library.Resource.Rid | undefined) ?? null}
                        onChange={location => field.onChange(location.rid)}
                        accept={['project', 'folder']}
                        placeholder='Choose a project or folder…'
                    />
                </Form.Control>
                <Form.Message />
            </Form.Item>
        )} />
    )
}
