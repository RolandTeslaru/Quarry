import { Ontology } from '@quarry/shared/domain'
import { ContextMenu } from '@quarry/standard-ui/foundations/contextMenu'
import { Icon } from '@quarry/standard-ui/icons'
import { copyText } from '@/components/Copyable'

import OObject = Ontology.Object

interface Props {
    objectRids: OObject.Rid[]
}



// What names the objects. Several are copied one per line.
export function CopyMenu({ objectRids }: Props) {

    const primaryKeys = objectRids.map(rid => OObject.getPrimaryKey(rid))
    const typeRids    = new Set(objectRids.map(rid => OObject.getTypeRid(rid)))

    return (
        <ContextMenu.Sub>
            <ContextMenu.SubTrigger icon={<Icon name='duplicate' />}>
                Copy
            </ContextMenu.SubTrigger>
            <ContextMenu.SubContent>
                <ContextMenu.Item onSelect={() => void copyText(primaryKeys.join('\n'), 'Primary key')}>
                    <Icon name='key' />
                    Primary key
                </ContextMenu.Item>
                <ContextMenu.Item onSelect={() => void copyText(objectRids.join('\n'), 'Object RID')}>
                    <Icon name='id-number' />
                    Object RID
                </ContextMenu.Item>
                <ContextMenu.Item onSelect={() => void copyText([...typeRids].join('\n'), 'Object type RID')}>
                    <Icon name='cube' />
                    Object type RID
                </ContextMenu.Item>
            </ContextMenu.SubContent>
        </ContextMenu.Sub>
    )
}
