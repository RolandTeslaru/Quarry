import { Ontology } from '@quarry/shared/domain'
import { ObjectInstanceIcon } from '../OntologyIcons'

interface Props {
    item:  Ontology.Object.Meta
    ui?:   Ontology.ObjectType.Ui       // its type's
    size?: number
}



export function ObjectPreview({ item, ui, size = 24 }: Props) {
    return (
        <>
            {ui && <ObjectInstanceIcon ui={ui} size={size} />}
            <span className='min-w-0 flex-1 truncate font-medium'>{item.title || Ontology.Object.getPrimaryKey(item.rid)}</span>
        </>
    )
}
