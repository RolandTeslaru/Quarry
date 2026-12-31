import type { Ontology } from '@quarry/shared/domain'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ObjectTypePickerDropdown } from '@/SDKs/OntologySDK/ui/ObjectTypePickerDropdown'
import { DataListView } from '@/components/DataListView'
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
        query => [{ ...query.objectType.meta.getMany(value), enabled: value.length === 1 }],
    )

    let text: string | undefined

    if (value.length === 1)
        text = chosen.data?.[value[0]]?.name ?? '1 object type'
    else if (value.length > 1)
        text = `${number(value.length)} object types`

    return (
        <DataListView.Filter label={label} active={value.length > 0} onClear={() => onChange([])}>
            <ObjectTypePickerDropdown multiple value={value} onChange={onChange}>
                <DataListView.FilterButton label={label}>{text}</DataListView.FilterButton>
            </ObjectTypePickerDropdown>
        </DataListView.Filter>
    )
}
