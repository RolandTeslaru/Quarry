import { type Constellation, Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Icon } from '@quarry/standard-ui/icons'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { IndexationNotice } from '@/SDKs/OntologySDK/ui/IndexationStatus'
import { ObjectInstanceIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { ObjectProperties } from '@/SDKs/OntologySDK/ui/ObjectSearch/ObjectProperties'
import { Details, Detail } from '@/components/Details'
import { ErrorNotice } from '@/components/ErrorNotice'
import { number } from '@/utils/format'
import { ConstellationSDK } from '../sdk'
import { getItemsByObject, getNodesByObject } from '../selectors'
import { Histogram } from './Histogram'

import Link      = Ontology.Link
import Wayfinder = Ontology.Wayfinder
import Hop       = Ontology.Wayfinder.Hop
import Reference = Ontology.Object.Reference

interface Props {
    rid:       Constellation.Rid
    graph:     Wayfinder.Graph
    starts:    Reference[]
    edge?:     ConstellationSDK.Edge
    onSearch: () => void
    onLinked:  (extend: boolean) => void
}



export function Selection({ rid, graph, starts, edge, onSearch, onLinked }: Props) {

    const nodes = ConstellationSDK.useStore(state => state.documents[rid].nodes)

    const requested: Reference[] = []

    if (edge) {
        for (const link of edge.links)
            if (link.via)
                requested.push(link.via)
    } else if (starts.length === 1) {
        requested.push(starts[0])
    }

    const [, [details]] = OntologySDK.useWith(
        () => null,
        query => [query.wayfinder.objects({ starts: requested })],
    )

    if (details.isLoading)
        return <Skeleton className='m-4 h-40' />

    if (details.isError)
        return <ErrorNotice error={details.error} />

    const items     = getItemsByObject(graph.items)
    const instances = getItemsByObject(details.data?.items ?? [])

    const names: Record<string, string> = {}

    for (const hop of graph.hops)
        names[Hop.getKey(hop)] = hop.name

    if (edge)
        return (
            <div className='overflow-y-auto p-4'>
                {edge.links.map(link => (
                    <section key={Link.getKey(link)} className='mb-4 flex flex-col gap-3'>
                        <h3 className='type-section-title'>
                            {names[Hop.getKey(Hop.getForLink(link))]}
                        </h3>
                        <Details>
                            <Detail label='From'>{items[Reference.getKey(link.from)]?.title ?? link.from.primaryKey}</Detail>
                            <Detail label='To'>{items[Reference.getKey(link.to)]?.title ?? link.to.primaryKey}</Detail>
                        </Details>
                        {link.via && <Properties item={instances[Reference.getKey(link.via)]} />}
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
    const types    = new Set(starts.map(object => object.objectTypeRid))

    const grouped = starts
        .map(object => selected[Reference.getKey(object)])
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
                            rid,
                            objects.map(object => selected[Reference.getKey(object)].rid),
                        )}
                    />
                )}
                {starts.map(object => {
                    const key  = Reference.getKey(object)
                    const type = graph.types[object.objectTypeRid]
                    const item = items[key]

                    if (starts.length === 1)
                        return <Properties key={key} item={instances[key]} />

                    return (
                        <Button
                            key={key}
                            className='h-auto w-full justify-start gap-2 p-2'
                            variant='minimal'
                            onClick={() => ConstellationSDK.actions.graph.select(rid, [selected[key].rid])}
                        >
                            {type && <ObjectInstanceIcon ui={type.ui} size={24} />}
                            <span className='truncate'>{item?.title ?? object.primaryKey}</span>
                            {!item && <span className='type-secondary'>Unavailable</span>}
                        </Button>
                    )
                })}
            </div>

            <div className='flex shrink-0 flex-col gap-2 border-t p-3'>
                <Button variant='minimal' icon='link' onClick={() => onLinked(false)}>
                    Select linked objects
                    <span className='type-secondary ml-auto'>L</span>
                </Button>
                {grouped.length > 0 && (
                    <Button
                        variant='minimal'
                        icon='ungroup-objects'
                        onClick={() => ConstellationSDK.actions.graph.ungroup(rid, grouped.map(node => node.rid))}
                    >
                        Ungroup
                        <span className='type-secondary ml-auto tabular-nums'>{number(grouped.length)}</span>
                    </Button>
                )}
                <Button intent='primary' icon='path-search' disabled={types.size > 1} onClick={onSearch}>
                    Search from here
                </Button>
            </div>
        </>
    )
}

interface PropertiesProps {
    item?: Ontology.Object.Instance
}



function Properties({ item }: PropertiesProps) {

    const [, [definition]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType(item?.object.objectTypeRid ?? null)],
    )

    if (!item)
        return <p className='type-secondary'>Object unavailable</p>

    if (definition.isPending)
        return <Skeleton className='h-40' />

    if (definition.isError)
        return <ErrorNotice error={definition.error} />

    const type = definition.data
    const { object, properties, title } = item

    return (
        <section className='flex flex-col gap-4'>
            <div className='flex items-center gap-3'>
                <ObjectInstanceIcon ui={type.ui} size={40} />
                <div className='min-w-0'>
                    <h3 className='type-section-title wrap-anywhere'>{title}</h3>
                    <span className='type-secondary wrap-anywhere'>{type.name} · {object.primaryKey}</span>
                </div>
            </div>

            <IndexationNotice objectTypeRid={object.objectTypeRid} />

            <h4 className='flex items-center gap-2 border-t pt-4 text-sm font-medium'>
                <Icon name='properties' />
                Properties
            </h4>
            <ObjectProperties properties={properties} definitions={type.properties} />
        </section>
    )
}
