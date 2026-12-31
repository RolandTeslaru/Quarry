import { useState } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Popover } from '@quarry/standard-ui/foundations/popover'
import { cn } from '@quarry/standard-ui/utils/cn'
import { number } from '@/utils/format'
import { LinkTypeBrowser } from './browser'
import { LinkFilters } from './filters'

import Wayfinder = Ontology.Wayfinder
import Hop       = Ontology.Wayfinder.Hop

export interface Links {
    hops:    Hop.Details[]
    // On the objects that store the links.
    filters: Wayfinder.Condition[]
}

interface Props {
    types:    Wayfinder.Relationships['types']
    // The link types the step can follow, each in one direction.
    hops:     Hop.Details[]
    value:    Wayfinder.Step
    onChange: (links: Links) => void
}



export function LinkTypeSelector(props: Props) {

    const { hops, value } = props

    const [open, setOpen] = useState(false)

    const selected = new Set(value.hops.map(Hop.getKey))
    const filters  = value.filters.filter(filter => filter.on === 'link').length

    let label = 'Any link type'

    if (selected.size === 1)
        label = hops.find(hop => selected.has(Hop.getKey(hop)))?.name ?? 'Unavailable link type'
    else if (selected.size > 1)
        label = `${number(selected.size)} link types`

    if (filters)
        label += filters === 1 ? ' · 1 filter' : ` · ${number(filters)} filters`

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger asChild>
                <Button icon='link' size='sm' endIcon='caret-down' className='max-w-full rounded-full'>
                    <span className='truncate'>{label}</span>
                </Button>
            </Popover.Trigger>

            <Popover.Content
                side='left'
                sideOffset={10}
                collisionPadding={12}
                className='flex h-96 max-h-(--radix-popover-content-available-height)
                    max-w-(--radix-popover-content-available-width) flex-col bg-popover/90 p-0'
                // A filter can open a dialog to choose objects in, which takes the focus.
                onFocusOutside={event => event.preventDefault()}
            >
                <SelectorContent {...props} close={() => setOpen(false)} />
            </Popover.Content>
        </Popover.Root>
    )
}



function SelectorContent({ types, hops, value, onChange, close }: Props & { close: () => void }) {

    const [initial] = useState(() => ({
        keys:    new Set(value.hops.map(Hop.getKey)),
        filters: value.filters.filter(filter => filter.on === 'link'),
    }))

    const [chosen, setChosen]   = useState<ReadonlySet<string>>(initial.keys)
    const [filters, setFilters] = useState(initial.filters)

    const selected       = hops.filter(hop => chosen.has(Hop.getKey(hop)))
    const intermediaries = [...new Set(selected.flatMap(hop => hop.intermediary ?? []))]

    const changedLinks = chosen.size !== initial.keys.size || [...initial.keys].some(key => !chosen.has(key))
    const changed      = changedLinks || filters !== initial.filters

    function toggle(hop: Hop.Details) {

        const key  = Hop.getKey(hop)
        const next = new Set(chosen)

        if (next.has(key))
            next.delete(key)
        else
            next.add(key)

        setChosen(next)
    }

    function apply() {
        onChange({
            hops:    selected,
            filters: filters.filter(filter => intermediaries.includes(filter.objectTypeRid)),
        })
        close()
    }

    return (
        <>
            <div className='flex min-h-0 flex-1'>
                {/* On the left, where the popover grows, so the list stays under the mouse. */}
                <div
                    inert={!intermediaries.length}
                    className={cn(
                        'shrink-0 overflow-hidden transition-[width] duration-200 ease-out motion-reduce:transition-none',
                        intermediaries.length ? 'w-72' : 'w-0',
                    )}
                >
                    <LinkFilters
                        types={types}
                        intermediaries={intermediaries}
                        filters={filters}
                        onChange={setFilters}
                    />
                </div>

                <div className='flex w-xl min-w-0 flex-col'>
                    <LinkTypeBrowser types={types} hops={hops} chosen={chosen} onToggle={toggle} />
                </div>
            </div>

            <div className='flex shrink-0 items-center justify-end gap-2 border-t p-2'>
                {changedLinks && value.filters.some(filter => filter.on === 'object') && (
                    <span className='type-secondary mr-auto'>This clears the filters on the card below.</span>
                )}
                <Button size='sm' variant='minimal' onClick={close}>Cancel</Button>
                <Button size='sm' intent='primary' disabled={!changed} onClick={apply}>
                    Apply ({number(chosen.size)})
                </Button>
            </div>
        </>
    )
}
