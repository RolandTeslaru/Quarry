import type { Ontology } from '@quarry/shared/domain'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'

interface Props {
    objectType: Ontology.ObjectType.Meta | undefined
}



/** An object type by its icon and name, or a placeholder for one the user can't see. */
export function ObjectTypeName({ objectType }: Props) {
    if (!objectType)
        return <span className='text-muted-foreground'>Hidden object type</span>

    return (
        <span className='flex min-w-0 items-center gap-1.5'>
            <ObjectTypeIcon ui={objectType.ui} />
            <span className='truncate'>{objectType.name}</span>
        </span>
    )
}
