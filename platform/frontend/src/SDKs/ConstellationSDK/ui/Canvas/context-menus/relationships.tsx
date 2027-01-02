import { Ontology } from '@quarry/shared/domain'
import { Badge } from '@quarry/standard-ui/foundations/Badge'
import { ContextMenu } from '@quarry/standard-ui/foundations/contextMenu'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { cn } from '@quarry/standard-ui/utils/cn'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { number } from '@/utils/format'
import { ConstellationSDK } from '../../../sdk'

// The names' widths, uneven like real ones.
const SKELETON_ROWS = ['w-20', 'w-28', 'w-16']



export function Relationships() {

    const starts = ConstellationSDK.useStore(state => ConstellationSDK.selectors.getSelectedObjects(state.document!))

    const [, [neighbors]] = OntologySDK.useWith(
        () => null,
        query => [query.wayfinder.getNeighbors({ starts })],
    )

    if (neighbors.isPending)
        return <RelationshipsSkeleton />

    if (neighbors.isError)
        return <ContextMenu.Label>Couldn’t load relationships</ContextMenu.Label>

    if (neighbors.data.partial)
        return <ContextMenu.Label>Too many to list · Start from here instead</ContextMenu.Label>

    if (!neighbors.data.relationships.length)
        return <ContextMenu.Label>No links</ContextMenu.Label>

    return (
        <>
            {neighbors.data.relationships.map(({ hop, target, links, count }) => (
                <ContextMenu.Item
                    key={Ontology.Wayfinder.Hop.getKey(hop)}
                    onSelect={() => ConstellationSDK.actions.document.connect(links)}
                >
                    <ObjectTypeIcon ui={target.ui} size={18} className='-mx-px' />
                    {hop.name}
                    <Badge variant='secondary' className='ml-auto bg-foreground/10 tabular-nums'>{number(count)}</Badge>
                </ContextMenu.Item>
            ))}
        </>
    )
}



// Rows of the same shape and height as the real ones. How many there are isn't known yet.
function RelationshipsSkeleton() {
    return (
        <div role='status' aria-label='Loading relationships'>
            {SKELETON_ROWS.map((width, index) => (
                <div key={index} className='flex h-7.5 items-center gap-2 px-[7px]'>
                    <Skeleton className='-mx-px size-4.5 shrink-0 rounded-[11%] bg-foreground/10' />
                    <Skeleton className={cn('h-3 bg-foreground/10', width)} />
                    <Skeleton className='ml-auto h-5 w-6 rounded-sm bg-foreground/10' />
                </div>
            ))}
        </div>
    )
}
