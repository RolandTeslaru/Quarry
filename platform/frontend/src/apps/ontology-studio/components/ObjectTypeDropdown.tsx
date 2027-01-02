import type { Ontology } from '@quarry/shared/domain'
import { ObjectTypePickerDropdown } from '@/SDKs/OntologySDK/ui/ObjectTypePickerDropdown'
import type { DataListView } from '@/components/DataListView'

/** Narrows a list's column to some object types, from its header. */
export function ObjectTypeDropdown({ value, onChange, children }: DataListView.FilterDropdownProps) {
    return (
        <ObjectTypePickerDropdown
            multiple
            value={value as Ontology.ObjectType.Rid[]}
            onChange={onChange}
        >
            {children}
        </ObjectTypePickerDropdown>
    )
}
