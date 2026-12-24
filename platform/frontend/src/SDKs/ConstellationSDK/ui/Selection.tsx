import { useState } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { IndexationNotice } from '@/SDKs/OntologySDK/ui/IndexationStatus'
import { ObjectInstanceIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { ObjectProperties } from '@/SDKs/OntologySDK/ui/ObjectSearch/ObjectProperties'
import { Details, Detail } from '@/components/Details'
import { ErrorNotice } from '@/components/ErrorNotice'
import { number } from '@/utils/format'
import { ConstellationSDK } from '../sdk'
import { getCanvasEdges, getEdges, getItemsByObject, getNodesByObject } from '../selectors'
import { Histogram } from './Histogram'

import Link      = Ontology.Link
import Wayfinder = Ontology.Wayfinder
import Hop       = Ontology.Wayfinder.Hop
import OObject   = Ontology.Object

// The label and the value of each row, uneven like real ones.
const SKELETON_ROWS = [
    ['w-10', 'w-20'],
    ['w-14', 'w-28'],
    ['w-16', 'w-24'],
    ['w-12', 'w-36'],
    ['w-18', 'w-20'],
    ['w-14', 'w-16'],
    ['w-20', 'w-32'],
    ['w-12', 'w-24'],
]

interface Props {
    graph: Wayfinder.Graph
}



export function Selection({ graph }: Props) {

    const [constellation, details] = ConstellationSDK.useStore(({ constellation, view }) => [
        constellation!,
        view.details,
    ] as const)

    const { nodes } = constellation

    const edge = details && details !== 'selection'
        ? getCanvasEdges(nodes, getEdges(nodes, graph.links))[details]
        : undefined

    const starts = ConstellationSDK.selectors.getSelectedObjects(constellation)

    const items = getItemsByObject(graph.items)

    const names: Record<string, string> = {}

    for (const hop of graph.hops)
        names[Hop.getKey(hop)] = hop.name

    if (edge)
        return (
            <div className='overflow-y-auto p-4'>
                {edge.links.map(link => (
                    <section key={Link.getId(link)} className='mb-4 flex flex-col gap-3'>
                        <h3 className='type-section-title'>
                            {names[Hop.getKey(Hop.getForLink(link))]}
                        </h3>
                        <Details>
                            <Detail label='From'>{items[link.from]?.title ?? OObject.getPrimaryKey(link.from)}</Detail>
                            <Detail label='To'>{items[link.to]?.title ?? OObject.getPrimaryKey(link.to)}</Detail>
                        </Details>
                        {link.intermediary && (
                            <Intermediary objectRid={link.intermediary.objectRid} initiallyOpen={edge.links.length === 1} />
                        )}
                    </section>
                ))}
            </div>
        )

    if (!starts.length)
        return (
            <p className='type-secondary p-4'>
                Select an object to inspect it. Shift-drag to select an area, or hold ⌘ / Ctrl to select several objects.
            </p>
        )

    const selected = getNodesByObject(nodes)
    const types    = new Set(starts.map(start => OObject.getTypeRid(start)))

    const grouped = starts
        .map(start => selected[start])
        .filter(node => node.groupRid)

    return (
        <>
            <div className='min-h-0 flex-1 overflow-y-auto p-4'>
                {starts.length > 1 && (
                    <Histogram
                        key={JSON.stringify(starts)}
                        starts={starts}
                        types={graph.types}
                        onSelect={objects => ConstellationSDK.actions.graph.select(
                            objects.map(objectRid => selected[objectRid].rid),
                        )}
                    />
                )}
                {starts.map(start => {
                    const type = graph.types[OObject.getTypeRid(start)]
                    const item = items[start]

                    if (starts.length === 1)
                        return <Properties key={start} objectRid={start} />

                    return (
                        <Button
                            key={start}
                            className='h-auto w-full justify-start gap-2 p-2'
                            variant='minimal'
                            onClick={() => ConstellationSDK.actions.graph.select([selected[start].rid])}
                        >
                            {type && <ObjectInstanceIcon ui={type.ui} size={24} />}
                            <span className='truncate'>{item?.title ?? OObject.getPrimaryKey(start)}</span>
                            {!item && <span className='type-secondary'>Unavailable</span>}
                        </Button>
                    )
                })}
            </div>

            <div className='flex shrink-0 flex-col gap-2 border-t p-3'>
                <Button variant='minimal' icon='link' onClick={() => ConstellationSDK.actions.graph.selectLinked({ keepSelection: false })}>
                    Select linked objects
                    <span className='type-secondary ml-auto'>L</span>
                </Button>
                {grouped.length > 0 && (
                    <Button
                        variant='minimal'
                        icon='ungroup-objects'
                        onClick={() => ConstellationSDK.actions.graph.ungroup(grouped.map(node => node.rid))}
                    >
                        Ungroup
                        <span className='type-secondary ml-auto tabular-nums'>{number(grouped.length)}</span>
                    </Button>
                )}
                <Button
                    intent='primary'
                    icon='path-search'
                    disabled={types.size > 1}
                    onClick={() => void ConstellationSDK.actions.wayfinder.openFromSelection()}
                >
                    Search from here
                </Button>
            </div>
        </>
    )
}

interface IntermediaryProps {
    objectRid:     OObject.Rid
    initiallyOpen: boolean
}



// An edge can stand for hundreds of links, so each one's properties load when it's opened.
function Intermediary({ objectRid, initiallyOpen }: IntermediaryProps) {

    const [open, setOpen] = useState(initiallyOpen)

    if (open)
        return <Properties objectRid={objectRid} />

    return (
        <Button
            size='xs'
            variant='minimal'
            icon='chevron-down'
            className='-ml-1.5 self-start'
            onClick={() => setOpen(true)}
        >
            Show properties
        </Button>
    )
}

interface PropertiesProps {
    objectRid: OObject.Rid
}



function Properties({ objectRid }: PropertiesProps) {

    const [, [definition, object]] = OntologySDK.useWith(
        () => null,
        query => [
            query.objectType(OObject.getTypeRid(objectRid)),
            query.object(objectRid),
        ],
    )

    if (definition.isError || object.isError)
        return <ErrorNotice error={definition.error ?? object.error} />

    if (definition.isPending || object.isPending)
        return <PropertiesSkeleton />

    if (!object.data)
        return <p className='type-secondary'>Object unavailable</p>

    const type = definition.data
    const { rid, properties, title } = object.data

    return (
        <section className='flex flex-col gap-4'>
            <div className='flex items-center gap-3'>
                <ObjectInstanceIcon ui={type.ui} size={40} />
                <div className='min-w-0'>
                    <h3 className='type-section-title wrap-anywhere'>{title}</h3>
                    <span className='type-secondary wrap-anywhere'>{type.name} · {OObject.getPrimaryKey(rid)}</span>
                </div>
            </div>

            <IndexationNotice objectTypeRid={type.rid} />

            <h4 className='flex items-center gap-2 border-t pt-4 text-sm font-medium'>
                <Icon name='properties' />
                Properties
            </h4>
            <ObjectProperties properties={properties} definitions={type.properties} />
        </section>
    )
}



// The same shape and heights as Properties, so nothing moves when it loads.
function PropertiesSkeleton() {
    return (
        <div role='status' aria-label='Loading properties' className='flex flex-col gap-4'>
            <div className='flex items-center gap-3'>
                <Skeleton className='size-10 bg-foreground/10' />
                <div className='flex h-12 flex-col justify-evenly'>
                    <Skeleton className='h-4 w-36 bg-foreground/10' />
                    <Skeleton className='h-3 w-24 bg-foreground/10' />
                </div>
            </div>

            <div className='flex h-9.25 items-end gap-2 border-t'>
                <Skeleton className='my-0.5 size-4 rounded-sm bg-foreground/10' />
                <Skeleton className='my-1 h-3 w-18 bg-foreground/10' />
            </div>

            <div className='flex flex-col gap-2.5'>
                {SKELETON_ROWS.map(([label, value], index) => (
                    <div key={index} className='grid h-5 grid-cols-[6.5rem_1fr] items-center gap-x-3'>
                        <Skeleton className={cn('h-3 bg-foreground/10', label)} />
                        <Skeleton className={cn('h-3 bg-foreground/10', value)} />
                    </div>
                ))}
            </div>
        </div>
    )
}
