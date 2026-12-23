import { useState, type ReactNode } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import type { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { type Constellation, Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { PanelStack } from '@quarry/standard-ui/foundations/panelStack'
import { ConstellationSDK } from '../../sdk'
import { Node } from './Node'
import { getSummary, ObjectFilters } from './ObjectFilters'
import { StepCard } from './StepCard'
import { Run } from './Run'

import Wayfinder = Ontology.Wayfinder

interface Props {
    rid:           Constellation.Rid
    relationships: Wayfinder.Relationships
    search:        Wayfinder.Search

    // Beside the search's name.
    children:      ReactNode
}

const START = 'start'



export function Builder({ rid, relationships, search, children }: Props) {

    const { types, directions } = relationships

    const form = useForm<z.input<typeof Wayfinder.Search>, unknown, Wayfinder.Search>({
        resolver:      zodResolver(Wayfinder.Search),
        defaultValues: search,
    })

    const steps = useFieldArray({
        control: form.control,
        name:    'steps',
    })

    // The plan outlives the panel that shows it, which still needs it while sliding away.
    const [plan, setPlan]     = useState<ReturnType<typeof Wayfinder.planPaths> | null>(null)
    const [staged, setStaged] = useState(false)
    const [saved, setSaved]   = useState(false)

    // Kept here so that a step stays minimized after staging and coming back.
    const [minimized, setMinimized] = useState<ReadonlySet<string>>(new Set())

    const choices = Wayfinder.getStepDirections(directions, form.watch() as Wayfinder.Search)

    function toggleMinimized(id: string) {
        const next = new Set(minimized)

        if (next.has(id))
            next.delete(id)
        else
            next.add(id)

        setMinimized(next)
    }

    function removeStep(index: number) {
        const remaining = Wayfinder.removeStep(directions, form.getValues() as Wayfinder.Search, index)

        steps.remove(index)

        // Set in place: replacing the array would give every step a new identity.
        for (const [position, step] of remaining.entries())
            form.setValue(`steps.${position}`, step, { shouldDirty: true })
    }

    function stage(values: Wayfinder.Search) {
        if (!values.start.types.length) {
            form.setError('start', { message: 'Choose what to start from.' })
            return
        }

        setPlan(Wayfinder.planPaths(directions, values.start, values.steps))
        setStaged(true)
    }

    function save(values: Wayfinder.Search) {
        const { searches } = ConstellationSDK.state.documents[rid]
        const others = searches.filter(item => item.name !== values.name)

        ConstellationSDK.actions.graph.setSearches(rid, [...others, values])
        form.reset(values)
        setSaved(true)
    }

    function renderPanel(index: number) {

        if (index === 1)
            return plan && (
                <Run
                    rid={rid}
                    relationships={relationships}
                    plan={plan}
                    onEdit={() => setStaged(false)}
                />
            )

        return (
            <Form.Root {...form}>
                <form className='flex min-h-0 flex-1 flex-col' onSubmit={form.handleSubmit(stage)}>
                    <div className='flex shrink-0 items-start gap-1 border-b p-2'>
                        <Form.Field
                            control={form.control}
                            name='name'
                            render={({ field }) => (
                                <Form.Item className='min-w-0 flex-1'>
                                    <Form.Control>
                                        <Input {...field} aria-label='Search name' size='sm' />
                                    </Form.Control>
                                    <Form.Message />
                                </Form.Item>
                            )}
                        />
                        <Button
                            variant='minimal'
                            icon='bookmark'
                            aria-label='Save search in graph'
                            onClick={form.handleSubmit(save)}
                        />
                        {children}
                    </div>

                    <div className='surface-content min-h-0 flex-1 overflow-y-auto p-3'>
                        {saved && !form.formState.isDirty && (
                            <p role='status' className='type-secondary mb-3'>Search added to this graph.</p>
                        )}
                        <Form.Field
                            control={form.control}
                            name='start'
                            render={({ field }) => {
                                const start = field.value as Wayfinder.Start

                                return (
                                    <Form.Item className='block'>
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
                                                onChange={field.onChange}
                                            />
                                        </Node>
                                        <Form.Message className='mt-1' />
                                    </Form.Item>
                                )
                            }}
                        />

                        {steps.fields.map((step, index) => (
                            <Form.Field
                                key={step.id}
                                control={form.control}
                                name={`steps.${index}`}
                                render={({ field }) => (
                                    <Form.Item className='block'>
                                        <StepCard
                                            types={types}
                                            directions={choices[index]}
                                            index={index}
                                            length={steps.fields.length}
                                            minimized={minimized.has(step.id)}
                                            value={field.value as Wayfinder.Step}
                                            onChange={field.onChange}
                                            onRemove={() => removeStep(index)}
                                            onToggle={() => toggleMinimized(step.id)}
                                        />
                                        <Form.Message />
                                    </Form.Item>
                                )}
                            />
                        ))}

                        <div className='mt-4 flex justify-center'>
                            <Button
                                size='sm'
                                icon='plus'
                                disabled={steps.fields.length >= Wayfinder.MAX_DEPTH}
                                onClick={() => steps.append(Wayfinder.createStep())}
                            >
                                Add step
                            </Button>
                        </div>
                    </div>

                    <div className='shrink-0 border-t p-2'>
                        <Button type='submit' intent='primary' icon='path-search' className='w-full'>
                            Stage query
                        </Button>
                    </div>
                </form>
            </Form.Root>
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
