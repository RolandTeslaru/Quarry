import { use, useEffect, useRef, useState } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { PanelStackContext } from '@quarry/standard-ui/foundations/panelStack'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { errorMessage } from '@/SDKs/api'
import { ConstellationSDK } from '../../sdk'

import Link      = Ontology.Link
import Wayfinder = Ontology.Wayfinder
import Hop       = Ontology.Wayfinder.Hop

interface Props {
    relationships: Wayfinder.Relationships
    plan:          ReturnType<typeof Wayfinder.planPaths>
}

interface Result {
    links:    Link[]
    partial?: boolean
    error?:   string
}



export function StagingPanel({ relationships, plan }: Props) {

    const stack = use(PanelStackContext)

    const { types, hops } = relationships

    const edges = ConstellationSDK.useStore(state => state.constellation!.edges)

    const names: Record<string, string> = {}

    for (const hop of hops)
        names[Hop.getKey(hop)] = hop.name

    const [included, setIncluded]         = useState(() => new Set(plan.paths.keys()))
    const [results, setResults]           = useState<Record<number, Result>>({})
    const [pauseOnMatch, setPauseOnMatch] = useState(false)
    const [running, setRunning]           = useState(false)

    const pause = useRef(false)

    useEffect(() => () => {
        pause.current = true
    }, [])

    const existing = new Set(ConstellationSDK.selectors.getLinks(edges).map(Link.getId))
    const links    = new Map<Link.Id, Link>()

    for (const result of Object.values(results))
        for (const link of result.links) {
            const id = Link.getId(link)

            if (!existing.has(id))
                links.set(id, link)
        }

    const matched   = Object.values(results).some(result => result.links.length)
    const completed = Object.keys(results).length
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

    async function run() {
        pause.current = false
        setRunning(true)

        for (const [index, path] of plan.paths.entries()) {
            if (pause.current)
                break

            if (!included.has(index) || results[index])
                continue

            try {
                const data   = await OntologySDK.fetch(OntologySDK.query.wayfinder.getPaths(path))
                const result = {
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

        setRunning(false)
    }

    return (
        <div className='flex min-h-0 flex-1 flex-col'>
            <div className='flex items-center justify-between border-b p-3'>
                <Button variant='minimal' icon='chevron-left' disabled={running} onClick={stack.pop}>Edit</Button>
                <h3 className='text-sm font-medium'>Query paths</h3>
                <span className='type-secondary'>{completed} / {included.size}</span>
            </div>

            <div className='min-h-0 flex-1 space-y-3 overflow-y-auto p-3'>
                {plan.partial && <p className='type-secondary'>Planning limit reached. Only some paths are shown.</p>}
                {!plan.paths.length && (
                    <p className='type-secondary'>No compatible path. Check the start's type and each step's relationship.</p>
                )}
                {plan.paths.map((path, index) => {
                    const result = results[index]
                    const labels = path.hops.map(hop => names[Hop.getKey(hop)])

                    return (
                        <label key={index} className='surface flex items-start gap-2 rounded-md border p-3 text-sm'>
                            <Checkbox
                                className='mt-0.5'
                                checked={included.has(index)}
                                disabled={locked}
                                onCheckedChange={() => toggle(index)}
                            />
                            <span className='min-w-0 wrap-anywhere'>
                                {types[path.start.objectTypeRid].name} → {labels.join(' → ')}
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
                        <Button
                            icon='play'
                            intent='primary'
                            disabled={!included.size}
                            className='flex-1'
                            onClick={() => void run()}
                        >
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
                        onClick={() => ConstellationSDK.actions.graph.connect(links.values())}
                    >
                        Add {getLinkCount(links.size)} to canvas
                    </Button>
                )}
            </div>
        </div>
    )
}



function getLinkCount(count: number) {
    return count === 1 ? '1 link' : `${count} links`
}
