import { Ontology } from '@quarry/shared/domain'
import { ObjectInstanceIcon } from '../OntologyIcons'

interface Props {
    item:  Ontology.Object.Meta
    type:  Ontology.ObjectType.Meta | Ontology.ObjectType | undefined
    size?: number
}



export function ObjectPreview({ item, type, size = 24 }: Props) {
    return (
        <>
            {type && <ObjectInstanceIcon ui={type.ui} size={size} />}
            <span className='min-w-0 flex-1 truncate font-medium'>{item.title || Ontology.Object.getPrimaryKey(item.rid)}</span>
        </>
    )
}
