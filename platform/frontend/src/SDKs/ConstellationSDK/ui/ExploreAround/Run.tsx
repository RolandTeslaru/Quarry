import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { type Constellation, Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { errorMessage } from '@/SDKs/api'
import { ConstellationSDK } from '../../sdk'

import Wayfinder = Ontology.Wayfinder

interface Props {
    rid:    Constellation.Rid
    graph:  Wayfinder.Graph
    starts: Ontology.Object.Reference[]
    plan:   ReturnType<typeof Wayfinder.planPaths>
    onEdit: () => void
}

interface Result {
    links:    Wayfinder.Link[]
    partial?: boolean
    error?:   string
}

const Inputs = z.record(z.string(), Wayfinder.Condition.shape.value.min(1, 'Enter a value'))



export function Run({ rid, graph, starts, plan, onEdit }: Props) {

    const parameters = new Set<string>()
    const names: Record<string, string> = {}

    for (const direction of graph.directions)
        names[Wayfinder.relationKey(direction)] = direction.name

    for (const path of plan.paths)
        for (const hop of path.hops)
            for (const filter of hop.filters)
                if (isParameter(filter))
                    parameters.add(filter.value)

    const form = useForm<z.input<typeof Inputs>, unknown, z.output<typeof Inputs>>({
        resolver:      zodResolver(Inputs),
        defaultValues: Object.fromEntries([...parameters].map(name => [name, ''])),
    })

    const [included, setIncluded]       = useState(() => new Set(plan.paths.keys()))
    const [results, setResults]         = useState<Record<number, Result>>({})
    const [pauseOnMatch, setPauseOnMatch] = useState(false)
    const pause = useRef(false)

    useEffect(() => () => {
        pause.current = true
    }, [])

    const existing = new Set(graph.links.map(Wayfinder.linkKey))
    const links    = new Map<string, Wayfinder.Link>()

    for (const result of Object.values(results))
        for (const link of result.links) {
            const key = Wayfinder.linkKey(link)

            if (!existing.has(key))
                links.set(key, link)
        }

    const matched   = Object.values(results).some(result => result.links.length)
    const completed = Object.keys(results).length
    const running   = form.formState.isSubmitting
    const finished  = included.size > 0 && completed === included.size
    const locked    = completed > 0 || running

    function pauseAfterPath() {
        pause.current = true
    }

    function toggle(index: number) {
        const next = new Set(included)

        if (next.has(index))
            next.delete(index)
        else
            next.add(index)

        setIncluded(next)
    }

    async function run(values: z.output<typeof Inputs>) {
        pause.current = false

        for (const [index, path] of plan.paths.entries()) {
            if (pause.current)
                break

            if (!included.has(index) || results[index])
                continue

            try {
                const request = getRequest(path, starts, values)
                const data    = await OntologySDK.fetch(OntologySDK.query.wayfinder.paths(request))
                const result  = {
                    links:   data.links,
                    partial: data.partial,
                }

                setResults(previous => ({
                    ...previous,
                    [index]: result,
                }))

                if (data.links.length && pauseOnMatch)
                    break
            }
            catch (error) {
                setResults(previous => ({
                    ...previous,
                    [index]: {
                        links: [],
                        error: errorMessage(error),
                    },
                }))
            }
        }
    }

    return (
        <Form.Root {...form}>
            <form onSubmit={form.handleSubmit(run)} className='flex min-h-0 flex-1 flex-col'>
                <div className='flex items-center justify-between border-b p-3'>
                    <Button variant='minimal' icon='chevron-left' disabled={running} onClick={onEdit}>Edit</Button>
                    <h3 className='text-sm font-medium'>Query paths</h3>
                    <span className='type-secondary'>{completed} / {included.size}</span>
                </div>

                <div className='min-h-0 flex-1 space-y-3 overflow-y-auto p-3'>
                    {plan.partial && <p className='type-secondary'>Planning limit reached. Only some paths are shown.</p>}
                    {!plan.paths.length && (
                        <p className='type-secondary'>No compatible path. Check the starting types and link directions.</p>
                    )}
                    {[...parameters].map(name => (
                        <Form.Field
                            key={name}
                            name={name}
                            control={form.control}
                            render={({ field }) => (
                                <Form.Item>
                                    <Form.Label>{name}</Form.Label>
                                    <Form.Control>
                                        <Input {...field} readOnly={locked} size='sm' />
                                    </Form.Control>
                                    <Form.Message />
                                </Form.Item>
                            )}
                        />
                    ))}
                    {plan.paths.map((path, index) => {
                        const result = results[index]
                        const labels = path.hops.map(hop => names[Wayfinder.relationKey(hop)])

                        return (
                            <label key={index} className='surface flex items-start gap-2 rounded-md border p-3 text-sm'>
                                <Checkbox
                                    className='mt-0.5'
                                    checked={included.has(index)}
                                    disabled={locked}
                                    onCheckedChange={() => toggle(index)}
                                />
                                <span className='min-w-0 wrap-anywhere'>
                                    {graph.types[path.start].name} → {labels.join(' → ')}
                                    {result && (
                                        <span className='mt-1 block type-secondary'>
                                            {result.error ?? getLinkCount(result.links.length)}
                                            {result.partial && ' · Partial results'}
                                        </span>
                                    )}
                                </span>
                            </label>
                        )
                    })}
                </div>
                <div className='space-y-3 border-t p-3'>
                    <label className='flex items-center gap-2 text-sm'>
                        <Checkbox checked={pauseOnMatch} onCheckedChange={value => setPauseOnMatch(value === true)} />
                        Pause after a match
                    </label>
                    <div className='flex gap-2'>
                        {running && (
                            <Button icon='pause' className='flex-1' onClick={pauseAfterPath}>
                                Pause after path
                            </Button>
                        )}
                        {!running && !finished && (
                            <Button type='submit' icon='play' intent='primary' disabled={!included.size} className='flex-1'>
                                {completed ? 'Resume' : 'Run'}
                            </Button>
                        )}
                        {!running && completed > 0 && (
                            <Button icon='refresh' onClick={() => setResults({})}>Reset</Button>
                        )}
                    </div>
                    {finished && !links.size && (
                        <p role='status' className='type-secondary'>
                            {matched ? 'All matching links are already on the canvas.' : 'No links returned.'}
                        </p>
                    )}
                    {links.size > 0 && (
                        <Button
                            className='w-full'
                            intent='primary'
                            icon='send-to-graph'
                            disabled={running}
                            onClick={() => ConstellationSDK.actions.graph.connect(rid, links.values())}
                        >
                            Add {getLinkCount(links.size)} to canvas
                        </Button>
                    )}
                </div>
            </form>
        </Form.Root>
    )
}



function getLinkCount(count: number) {
    return count === 1 ? '1 link' : `${count} links`
}



function isParameter(filter: Wayfinder.Condition) {
    return filter.operator !== 'missing' && filter.operator !== 'present' && /^\$[a-zA-Z_]\w*$/.test(filter.value)
}



function getRequest(
    path:   Wayfinder.Path,
    starts: Ontology.Object.Reference[],
    values: Record<string, string>,
): Ontology.API.Wayfinder.GetPaths.Request {

    const hops = path.hops.map(hop => ({
        ...hop,
        filters: hop.filters.map(filter => {
            if (!isParameter(filter))
                return filter

            return {
                ...filter,
                value: values[filter.value],
            }
        }),
    }))

    return {
        starts: starts.filter(object => object.objectTypeRid === path.start),
        hops,
    }
}
