import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { cn } from '@quarry/standard-ui/utils/cn'
import { IndexationNotice } from '@/SDKs/OntologySDK/ui/IndexationStatus'
import { LinkInspector } from '@/SDKs/OntologySDK/ui/LinkInspector'
import { ObjectInspector } from '@/SDKs/OntologySDK/ui/ObjectInspector'
import { ObjectInstanceIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { number } from '@/utils/format'
import { ConstellationSDK } from '../sdk'
import { getCanvasEdges, getEdges, getItemsByObject, getNodesByObject } from '../selectors'
import { Histogram } from './Histogram'

import Link      = Ontology.Link
import Wayfinder = Ontology.Wayfinder
import Hop       = Ontology.Wayfinder.Hop
import OObject   = Ontology.Object

// Room for the drawer's close button.
const HEADER = 'pr-14'

interface Props {
    graph: Wayfinder.Graph
}



export function Selection({ graph }: Props) {

    const [document, details] = ConstellationSDK.useStore(({ document, details }) => [
        document!,
        details,
    ] as const)

    const { nodes } = document

    const edge = details && details !== 'selection'
        ? getCanvasEdges(nodes, getEdges(nodes, graph.links))[details]
        : undefined

    const starts = ConstellationSDK.selectors.getSelectedObjects(document)

    const items = getItemsByObject(graph.items)

    const names: Record<string, string> = {}

    for (const hop of graph.hops)
        names[Hop.getKey(hop)] = hop.name

    const selected = getNodesByObject(nodes)

    function inspect(objectRid: OObject.Rid) {
        ConstellationSDK.actions.document.select([selected[objectRid].rid])
        ConstellationSDK.actions.setDetails('selection')
    }

    if (edge)
        return (
            <>
                <ListHeader title='Links' count={edge.links.length} />

                <div className='min-h-0 flex-1 overflow-y-auto'>
                    {edge.links.map(link => (
                        <LinkInspector
                            key={Link.getId(link)}
                            link={link}
                            name={names[Hop.getKey(Hop.getForLink(link))]}
                            items={items}
                            types={graph.types}
                            defaultOpen={edge.links.length === 1}
                            onInspect={inspect}
                        />
                    ))}
                </div>
            </>
        )

    if (!starts.length)
        return (
            <p className={cn('type-secondary p-4', HEADER)}>
                Select an object to inspect it. Shift-drag to select an area, or hold ⌘ / Ctrl to select several objects.
            </p>
        )

    const types = new Set(starts.map(start => OObject.getTypeRid(start)))

    const grouped = starts
        .map(start => selected[start])
        .filter(node => node.groupRid)

    return (
        <>
            {starts.length === 1 && (
                <>
                    <ObjectInspector rid={starts[0]} headerClassName={HEADER} />

                    <div className='border-t px-4 py-2 empty:hidden'>
                        <IndexationNotice objectTypeRid={OObject.getTypeRid(starts[0])} />
                    </div>
                </>
            )}

            {starts.length > 1 && (
                <>
                    <ListHeader title='Objects' count={starts.length} />

                    <div className='min-h-0 flex-1 overflow-y-auto p-4'>
                        <Histogram
                            key={JSON.stringify(starts)}
                            starts={starts}
                            types={graph.types}
                            onSelect={objects => ConstellationSDK.actions.document.select(
                                objects.map(objectRid => selected[objectRid].rid),
                            )}
                        />

                        {starts.map(start => {
                            const type = graph.types[OObject.getTypeRid(start)]
                            const item = items[start]

                            return (
                                <Button
                                    key={start}
                                    className='h-auto w-full justify-start gap-2 p-2'
                                    variant='minimal'
                                    onClick={() => ConstellationSDK.actions.document.select([selected[start].rid])}
                                >
                                    {type && <ObjectInstanceIcon ui={type.ui} size={24} />}
                                    <span className='truncate'>{item?.title ?? OObject.getPrimaryKey(start)}</span>
                                    {!item && <span className='type-secondary'>Unavailable</span>}
                                </Button>
                            )
                        })}
                    </div>
                </>
            )}

            <div className='flex shrink-0 flex-col gap-2 border-t p-3'>
                <Button variant='minimal' icon='link' onClick={() => ConstellationSDK.actions.document.selectLinked({ keepSelection: false })}>
                    Select linked objects
                    <span className='type-secondary ml-auto'>L</span>
                </Button>
                {grouped.length > 0 && (
                    <Button
                        variant='minimal'
                        icon='ungroup-objects'
                        onClick={() => ConstellationSDK.actions.document.ungroup(grouped.map(node => node.rid))}
                    >
                        Ungroup
                        <span className='type-secondary ml-auto tabular-nums'>{number(grouped.length)}</span>
                    </Button>
                )}
                <Button
                    intent='primary'
                    icon='path-search'
                    disabled={types.size > 1}
                    onClick={() => void ConstellationSDK.actions.wayfinder.startHere()}
                >
                    Start from here
                </Button>
            </div>
        </>
    )
}



interface ListHeaderProps {
    title: string
    count: number
}



function ListHeader({ title, count }: ListHeaderProps) {
    return (
        <h3 className={cn('type-section-title shrink-0 border-b p-4', HEADER)}>
            {title} <span className='font-normal text-muted-foreground tabular-nums'>({number(count)})</span>
        </h3>
    )
}
