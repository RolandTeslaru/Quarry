import type { Library } from '@quarry/shared/domain'
import { LibrarySDK } from '@/SDKs/LibrarySDK/sdk'
import { DataListView } from '@/components/DataListView'
import { number } from '@/utils/format'

interface Props {
    value:    Library.Resource.Rid[]
    onChange: (rids: Library.Resource.Rid[]) => void
}



/** Narrows builds to those of some resources, chosen in the Library: `Resource: Aircraft`, `3 resources`, or any. */
export function BuildResourceFilter({ value, onChange }: Props) {

    const [first] = value

    const [resource] = LibrarySDK.useWith(
        state => first && state.resources[first],
        query => first ? [query.resource.getPath(first)] : [],
    )

    let text: string | undefined

    if (value.length === 1)
        text = resource?.name ?? '…'
    else if (value.length > 1)
        text = `${number(value.length)} resources`

    function select() {
        LibrarySDK.dialogs.resource.openSelector({
            accept:           ['dataset', 'object-type'],
            multiple:         true,
            initialCwd:       resource?.parentRid ?? undefined,
            initialSelection: value,
            onSelect:         onChange,
        })
    }

    return (
        <DataListView.Filter label='Resource' active={value.length > 0} onClear={() => onChange([])}>
            <DataListView.FilterButton label='Resource' onClick={select}>{text}</DataListView.FilterButton>
        </DataListView.Filter>
    )
}
