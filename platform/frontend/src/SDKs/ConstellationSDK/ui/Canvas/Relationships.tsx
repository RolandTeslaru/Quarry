import { Ontology } from '@quarry/shared/domain'
import { ContextMenu } from '@quarry/standard-ui/foundations/contextMenu'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { ConstellationSDK } from '../../sdk'
import { useCanvasActions } from './actions'



export function Relationships() {

    const { rid, starts } = useCanvasActions()

    const [, [neighbors]] = OntologySDK.useWith(
        () => null,
        query => [query.wayfinder.neighbors({ starts })],
    )

    if (neighbors.isPending)
        return <ContextMenu.Label>Loading relationships…</ContextMenu.Label>

    if (neighbors.isError)
        return <ContextMenu.Label>Couldn’t load relationships</ContextMenu.Label>

    if (neighbors.data.partial)
        return <ContextMenu.Label>Too many to list · Search from here instead</ContextMenu.Label>

    return (
        <>
            {neighbors.data.relationships.map(({ direction, target, links, count }) => (
                <ContextMenu.Item
                    key={Ontology.Wayfinder.relationKey(direction)}
                    disabled={!count}
                    onSelect={() => ConstellationSDK.actions.graph.connect(rid, links)}
                >
                    <ObjectTypeIcon ui={target.ui} size={18} />
                    {direction.name}
                    <span className='ml-auto pl-2 type-secondary tabular-nums'>{count}</span>
                </ContextMenu.Item>
            ))}
        </>
    )
}
