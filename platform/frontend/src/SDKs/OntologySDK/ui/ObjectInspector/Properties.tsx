import { useState } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { ScrollArea } from '@quarry/standard-ui/foundations/scrollArea'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import type { IconName } from '@quarry/standard-ui/icons'
import { Detail, Details } from '@/components/Details'
import { matchesSearch } from '@/hooks/useSearch'
import { PropertyValue } from './PropertyValue'

import OObject    = Ontology.Object
import ObjectType = Ontology.ObjectType
import Property   = Ontology.Property

// Fewer filled in can be read at a glance.
const SEARCHABLE_FROM = 10

const SEARCH_DELAY = 100

interface Props {
    object: OObject
    type:   ObjectType
    hasKey: boolean         // when there's no header to show it
}

interface Row {
    name:  string
    label: string
    value: Property.Value
}



// In the type's order, with the empty ones folded away.
export function Properties({ object, type, hasKey }: Props) {

    const [search, setSearch]       = useState('')
    const [showEmpty, setShowEmpty] = useState(false)

    const rows         = getRows(object, type, hasKey)
    const isSearchable = rows.filter(row => row.value !== null).length >= SEARCHABLE_FROM

    const matches = rows.filter(({ label, value }) => matchesSearch(`${label} ${value ?? ''}`, search))
    const filled  = matches.filter(row => row.value !== null)
    const empty   = matches.filter(row => row.value === null)

    return (
        <>
            {isSearchable && (
                <div className='shrink-0 px-4 pt-3'>
                    <SearchInput
                        size='sm'
                        shape='input'
                        aria-label='Filter properties'
                        placeholder='Filter properties…'
                        delay={SEARCH_DELAY}
                        onSearch={setSearch}
                    />
                </div>
            )}

            <ScrollArea.Root className='min-h-0 flex-1'>
                <div className='flex flex-col gap-3 p-4'>
                    {!matches.length && <p className='type-secondary'>No matching properties.</p>}

                    {filled.length > 0 && <Rows rows={filled} />}

                    {empty.length > 0 && <EmptyToggle count={empty.length} isOpen={showEmpty} onToggle={setShowEmpty} />}
                    {showEmpty && empty.length > 0 && <Rows rows={empty} />}
                </div>
            </ScrollArea.Root>
        </>
    )
}



function Rows({ rows }: { rows: Row[] }) {
    return (
        <Details className='wrap-anywhere'>
            {rows.map(({ name, label, value }) => (
                <Detail key={name} label={label}>
                    <PropertyValue value={value} />
                </Detail>
            ))}
        </Details>
    )
}



interface EmptyToggleProps {
    count:    number
    isOpen:   boolean
    onToggle: (isOpen: boolean) => void
}



function EmptyToggle({ count, isOpen, onToggle }: EmptyToggleProps) {

    let icon: IconName = 'chevron-down'
    let label          = `Show empty properties (${count})`

    if (isOpen) {
        icon  = 'chevron-up'
        label = `Hide empty properties (${count})`
    }

    return (
        <Button
            size='xs' variant='minimal' className='-ml-1.5 self-start'
            icon={icon}
            aria-expanded={isOpen}
            onClick={() => onToggle(!isOpen)}
        >
            {label}
        </Button>
    )
}



// Never the title, and the key only when it isn't in the header.
function getRows(object: OObject, type: ObjectType, hasKey: boolean): Row[] {

    const rows: Row[] = []

    for (const [name, { displayName }] of Object.entries(type.properties)) {
        if (name === type.primaryKey && !hasKey)
            continue

        if (name === type.titleProperty && name !== type.primaryKey)
            continue

        rows.push({
            name,
            label: displayName,
            value: object.properties[name as Property.ApiName] ?? null,
        })
    }

    return rows
}
