import { useState, type ReactNode } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Input } from '@quarry/standard-ui/foundations/input'
import { PanelStack } from '@quarry/standard-ui/foundations/panelStack'
import { ConstellationSDK } from '../../sdk'
import { Node } from './Node'
import { getSummary, ObjectFilters } from './ObjectFilters'
import { StepCard } from './StepCard'
import { Run } from './Run'

import Wayfinder = Ontology.Wayfinder

interface Props {
    relationships: Wayfinder.Relationships

    // Beside the search's name.
    children:      ReactNode
}

// Where the start is among the minimized cards; a step is at its index.
const START = -1



export function Builder({ relationships, children }: Props) {

    const { types, hops } = relationships

    const search = ConstellationSDK.useStore(state => state.view.search.search)

    const { name, start, steps } = search
    const { graph, wayfinder }   = ConstellationSDK.actions

    // The plan outlives the panel that shows it, which still needs it while sliding away.
    const [plan, setPlan]     = useState<ReturnType<typeof Wayfinder.planPaths> | null>(null)
    const [staged, setStaged] = useState(false)
    const [saved, setSaved]   = useState<Wayfinder.Search | null>(null)

    const [startMissing, setStartMissing] = useState(false)

    // Kept here so that a step stays minimized after staging and coming back.
    const [minimized, setMinimized] = useState<ReadonlySet<number>>(new Set())

    const choices = Wayfinder.getStepHops(hops, search)

    function toggleMinimized(position: number) {
        const next = new Set(minimized)

        if (next.has(position))
            next.delete(position)
        else
            next.add(position)

        setMinimized(next)
    }

    function changeStep(index: number, step: Wayfinder.Step) {
        wayfinder.update({ steps: steps.map((current, position) => position === index ? step : current) })
    }

    function removeStep(index: number) {
        const others = [...minimized].filter(position => position !== index)

        setMinimized(new Set(others.map(position => position > index ? position - 1 : position)))
        wayfinder.update({ steps: Wayfinder.removeStep(hops, search, index) })
    }

    function stage() {
        setStartMissing(!start.types.length)

        if (!start.types.length)
            return

        setPlan(Wayfinder.planPaths(hops, start, steps))
        setStaged(true)
    }

    function save() {
        const { searches } = ConstellationSDK.state.constellation!
        const others = searches.filter(item => item.name !== name)

        graph.setSearches([...others, search])
        setSaved(search)
    }

    function renderPanel(index: number) {

        if (index === 1)
            return plan && (
                <Run
                    relationships={relationships}
                    plan={plan}
                    onEdit={() => setStaged(false)}
                />
            )

        return (
            <div className='flex min-h-0 flex-1 flex-col'>
                <div className='flex shrink-0 items-start gap-1 border-b p-2'>
                    <Input
                        aria-label='Search name'
                        size='sm'
                        maxLength={100}
                        value={name}
                        onChange={event => wayfinder.update({ name: event.target.value })}
                    />
                    <Button
                        variant='minimal'
                        icon='bookmark'
                        aria-label='Save search in graph'
                        disabled={!name.trim()}
                        onClick={save}
                    />
                    {children}
                </div>

                <div className='surface-content min-h-0 flex-1 overflow-y-auto p-3'>
                    {saved === search && (
                        <p role='status' className='type-secondary mb-3'>Search added to this graph.</p>
                    )}

                    <Node
                        title='Start'
                        summary={getSummary(start, types)}
                        flagClassName='text-emerald-500'
                        minimized={minimized.has(START)}
                        onToggle={() => toggleMinimized(START)}
                    >
                        <ObjectFilters
                            types={types}
                            include={rid => types[rid] !== undefined}
                            value={start}
                            onChange={start => wayfinder.update({ start })}
                        />
                    </Node>
                    {startMissing && !start.types.length && (
                        <p role='alert' className='mt-1 type-secondary text-destructive'>Choose what to start from.</p>
                    )}

                    {steps.map((step, index) => (
                        <StepCard
                            key={index}
                            types={types}
                            hops={choices[index]}
                            index={index}
                            length={steps.length}
                            minimized={minimized.has(index)}
                            value={step}
                            onChange={step => changeStep(index, step)}
                            onRemove={() => removeStep(index)}
                            onToggle={() => toggleMinimized(index)}
                        />
                    ))}

                    <div className='mt-4 flex justify-center'>
                        <Button
                            size='sm'
                            icon='plus'
                            disabled={steps.length >= Wayfinder.MAX_DEPTH}
                            onClick={() => wayfinder.update({ steps: [...steps, Wayfinder.createStep()] })}
                        >
                            Add step
                        </Button>
                    </div>
                </div>

                <div className='shrink-0 border-t p-2'>
                    <Button intent='primary' icon='path-search' className='w-full' onClick={stage}>
                        Stage query
                    </Button>
                </div>
            </div>
        )
    }

    return (
        <PanelStack
            height='fill'
            className='min-h-0 flex-1'
            activeIndex={staged ? 1 : 0}
            renderPanel={renderPanel}
        />
    )
}
