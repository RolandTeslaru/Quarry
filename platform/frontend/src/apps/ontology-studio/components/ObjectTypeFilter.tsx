import { Button } from '@quarry/standard-ui/foundations/button'
import type { Ontology } from '@quarry/shared/domain'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ObjectTypePicker } from '@/SDKs/OntologySDK/ui/ObjectTypePicker'
import { number } from '@/utils/format'

interface Props {
    label:    string
    value:    Ontology.ObjectType.Rid[]
    onChange: (rids: Ontology.ObjectType.Rid[]) => void
}



/** Narrows a list to some object types: `From: Person`, `To: 3 object types`, or any. */
export function ObjectTypeFilter({ label, value, onChange }: Props) {

    const [, [chosen]] = OntologySDK.useWith(
        () => null,
        query => [{ ...query.objectTypeMetasByRid(value), enabled: value.length === 1 }],
    )

    let text = 'any'

    if (value.length === 1)
        text = chosen.data?.[value[0]]?.name ?? '1 object type'
    else if (value.length > 1)
        text = `${number(value.length)} object types`

    return (
        <ObjectTypePicker multiple value={value} onChange={onChange}>
            <Button size='sm' endIcon='caret-down' className='max-w-60'>
                <span className='truncate'>
                    <span className='text-muted-foreground'>{label}:</span> {text}
                </span>
            </Button>
        </ObjectTypePicker>
    )
}
