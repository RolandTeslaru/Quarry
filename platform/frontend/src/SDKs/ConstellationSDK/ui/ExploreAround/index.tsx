import { useState } from 'react'
import { type Constellation, Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Icon } from '@quarry/standard-ui/icons'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { ErrorNotice } from '@/components/ErrorNotice'
import { number } from '@/utils/format'
import { ConstellationSDK } from '../../sdk'
import type { Traversal } from '../Canvas/actions'
import { Builder } from './Builder'
import { SavedSearches } from './SavedSearches'

import Wayfinder = Ontology.Wayfinder

interface Props {
    rid:     Constellation.Rid
    graph:   Wayfinder.Graph
    starts:  Ontology.Object.Reference[]
    follow:  (mode: Traversal) => void
    pending: boolean
}



export function ExploreAround({ rid, graph, starts, follow, pending }: Props) {

    const [search, setSearch]   = useState<Wayfinder.Search | null>(null)
    const [message, setMessage] = useState('')

    const [, [neighbors]] = OntologySDK.useWith(
        () => null,
        query => [{
            ...query.wayfinder.neighbors({ starts }),
            enabled: starts.length > 0 && !search,
        }],
    )

    function build(direction?: Wayfinder.Direction) {
        setSearch({
            name:  direction?.name ?? 'New search',
            steps: [Wayfinder.createStep(direction)],
        })
    }

    if (!starts.length)
        return (
            <div className='flex flex-col items-center gap-3 p-6 text-center'>
                <Icon name='graph' className='size-8 text-muted-foreground' />
                <h3 className='type-section-title'>Select a starting object</h3>
                <p className='type-secondary'>Choose one or more objects on the canvas to explore their relationships.</p>
            </div>
        )

    if (search)
        return (
            <Builder
                rid={rid}
                graph={graph}
                starts={starts}
                search={search}
                onBack={() => setSearch(null)}
            />
        )

    const data    = neighbors.data
    const choices = data?.relationships

    function add(links: Wayfinder.Link[]) {
        const previous = new Set(graph.links.map(Wayfinder.linkKey))
        const fresh    = links.filter(link => !previous.has(Wayfinder.linkKey(link)))

        ConstellationSDK.actions.graph.connect(rid, fresh)
        setMessage(fresh.length ? '' : 'All matching links are already on the canvas.')
    }

    return (
        <div className='flex min-h-0 flex-1 flex-col'>
            <div className='flex items-center justify-between border-b p-3'>
                <span className='type-label'>{number(starts.length)} selected</span>
                <Button icon='plus' size='sm' onClick={() => build()}>Build search</Button>
            </div>

            <div className='min-h-0 flex-1 overflow-y-auto p-2'>
                <Button
                    variant='minimal'
                    icon='graph'
                    className='h-9 w-full justify-start'
                    disabled={!data?.links.length || data.partial}
                    onClick={() => data && add(data.links)}
                >
                    All linked objects
                </Button>
                <Button
                    variant='minimal'
                    icon='path'
                    className='h-9 w-full justify-start'
                    disabled={starts.length !== 2 || pending}
                    onClick={() => follow('shortest')}
                >
                    Shortest path
                    {starts.length !== 2 && <span className='ml-auto type-secondary'>Select two</span>}
                </Button>
                {starts.length > 1 && (
                    <Button
                        variant='minimal'
                        icon='people'
                        className='h-9 w-full justify-start'
                        disabled={pending}
                        onClick={() => follow('shared')}
                    >
                        Shared neighbors
                    </Button>
                )}
                <Button
                    variant='minimal'
                    icon='link'
                    className='h-9 w-full justify-start'
                    disabled={pending}
                    onClick={() => follow('canvas')}
                >
                    Links to objects on canvas
                </Button>

                <ErrorNotice error={neighbors.error} />
                {neighbors.isError && <Button icon='refresh' onClick={() => void neighbors.refetch()}>Retry</Button>}
                {pending && <p className='type-secondary p-2'>Following relationships…</p>}
                {message && <p role='status' className='type-secondary p-2'>{message}</p>}

                <h3 className='mt-2 border-t px-2 pt-4 pb-2 type-column-header'>Relationships</h3>
                {neighbors.isPending && <Skeleton className='h-16' />}
                {data?.partial && (
                    <p className='type-secondary p-2'>Partial counts. Open a relationship to narrow the search.</p>
                )}
                {choices?.length === 0 && <p className='type-secondary p-2'>No live relationships for this selection.</p>}

                {choices?.map(({ direction, target, links, count }) => (
                    <div key={Wayfinder.relationKey(direction)} className='flex items-center gap-1'>
                        <Button
                            variant='minimal'
                            className='h-auto min-w-0 flex-1 justify-start gap-2 p-2 text-left'
                            disabled={!links.length || data?.partial}
                            onClick={() => add(links)}
                        >
                            <ObjectTypeIcon ui={target.ui} size={28} />
                            <span className='flex min-w-0 flex-1 flex-col'>
                                <span className='truncate'>{direction.name}</span>
                                <span className='truncate type-secondary'>{target.name}</span>
                            </span>
                            <span className='rounded-sm bg-secondary px-1.5 type-secondary tabular-nums'>
                                {number(count)}
                            </span>
                        </Button>
                        <Button
                            size='xs'
                            variant='outlined'
                            aria-label={`Open ${direction.name} in builder`}
                            onClick={() => build(direction)}
                        >
                            Open
                        </Button>
                    </div>
                ))}

                {graph.unavailable.length > 0 && (
                    <p className='type-secondary p-2'>Unavailable in the live index: {graph.unavailable.join(', ')}</p>
                )}

                <SavedSearches rid={rid} onOpen={setSearch} />
            </div>
        </div>
    )
}
