import { useState } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import type { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { type Constellation, Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Form } from '@quarry/standard-ui/foundations/form'
import { Input } from '@quarry/standard-ui/foundations/input'
import { Icon } from '@quarry/standard-ui/icons'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { ConstellationSDK } from '../../sdk'
import { StepCard } from './StepCard'
import { Run } from './Run'

import Wayfinder = Ontology.Wayfinder

interface Props {
    rid:    Constellation.Rid
    graph:  Wayfinder.Graph
    starts: Ontology.Object.Reference[]
    search: Wayfinder.Search
    onBack: () => void
}



export function Builder({ rid, graph, starts, search, onBack }: Props) {

    const form = useForm<z.input<typeof Wayfinder.Search>, unknown, Wayfinder.Search>({
        resolver:      zodResolver(Wayfinder.Search),
        defaultValues: search,
    })

    const steps = useFieldArray({
        control: form.control,
        name:    'steps',
    })

    const [plan, setPlan]   = useState<ReturnType<typeof Wayfinder.planPaths> | null>(null)
    const [saved, setSaved] = useState(false)

    const counts: Record<Ontology.ObjectType.Rid, number> = {}

    for (const object of starts)
        counts[object.objectTypeRid] = (counts[object.objectTypeRid] ?? 0) + 1

    function stage(values: Wayfinder.Search) {
        setPlan(Wayfinder.planPaths(starts, graph.directions, values.steps))
    }

    function save(values: Wayfinder.Search) {
        const { searches } = ConstellationSDK.state.documents[rid]
        const others = searches.filter(item => item.name !== values.name)

        ConstellationSDK.actions.graph.setSearches(rid, [...others, values])
        form.reset(values)
        setSaved(true)
    }

    if (plan)
        return (
            <Run
                rid={rid}
                graph={graph}
                starts={starts}
                plan={plan}
                onEdit={() => setPlan(null)}
            />
        )

    return (
        <Form.Root {...form}>
            <form className='flex min-h-0 flex-1 flex-col' onSubmit={form.handleSubmit(stage)}>
                <div className='flex shrink-0 items-start gap-1 border-b p-3'>
                    <Button icon='chevron-left' aria-label='Back to relationships' variant='minimal' onClick={onBack} />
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
                </div>

                <div className='surface-content min-h-0 flex-1 overflow-y-auto p-3'>
                    {saved && !form.formState.isDirty && (
                        <p role='status' className='type-secondary mb-3'>Search added to this graph.</p>
                    )}
                    <h3 className='mb-2 flex items-center gap-1.5 type-eyebrow'>
                        <Icon name='flag' className='size-3 text-emerald-500' />
                        Start
                    </h3>
                    <div className='surface flex flex-wrap gap-2 rounded-md border p-3'>
                        {Object.entries(counts).map(([id, count]) => (
                            <span key={id} className='flex items-center gap-1.5 text-sm'>
                                {graph.types[id] && <ObjectTypeIcon ui={graph.types[id].ui} />}
                                {graph.types[id]?.name ?? 'Unavailable'}
                                <span className='rounded-sm bg-secondary px-1.5 type-secondary'>{count}</span>
                            </span>
                        ))}
                    </div>

                    {steps.fields.map((step, index) => (
                        <Form.Field
                            key={step.id}
                            control={form.control}
                            name={`steps.${index}`}
                            render={({ field }) => (
                                <Form.Item className='block'>
                                    <StepCard
                                        graph={graph}
                                        index={index}
                                        length={steps.fields.length}
                                        value={field.value as Wayfinder.Step}
                                        onChange={field.onChange}
                                        onRemove={() => steps.remove(index)}
                                    />
                                    <Form.Message />
                                </Form.Item>
                            )}
                        />
                    ))}

                    <div className='mt-3 flex justify-center'>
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

                <div className='shrink-0 border-t p-3'>
                    <Button type='submit' intent='primary' icon='path-search' className='w-full'>
                        Stage query
                    </Button>
                </div>
            </form>
        </Form.Root>
    )
}
