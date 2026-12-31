import type { Ref } from 'react'
import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query'
import { Ontology } from '@quarry/shared/domain'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { ListView } from '@/components/ListView'
import { Pagination } from '@/components/Pagination'

import Wayfinder = Ontology.Wayfinder
import Hop       = Ontology.Wayfinder.Hop

export interface Row {
    hop:      Hop.Details
    linkType: Ontology.LinkType
}

interface Props {
    ref:         Ref<HTMLDivElement>
    request:     UseInfiniteQueryResult<InfiniteData<Ontology.API.LinkType.List.Response>>
    types:       Wayfinder.Relationships['types']
    rows:        Row[]
    activeIndex: number
    chosen:      ReadonlySet<string>
    onActive:    (index: number) => void
    onToggle:    (hop: Hop.Details) => void
}



export function LinkTypeList({ ref, request, types, rows, activeIndex, chosen, onActive, onToggle }: Props) {
    return (
        <div
            ref={ref}
            role='group'
            aria-label='Link types'
            className='flex min-h-0 flex-col overflow-y-auto border-r p-1.5'
        >
            <Pagination.QueryResult
                request={request}
                skeleton={(
                    <ListView.Skeleton
                        checkbox
                        striped={false}
                        count={6}
                        iconClassName='h-5 w-14'
                        aria-label='Loading link types'
                    />
                )}
            >
                {() => (
                    <>
                        {!rows.length && !request.hasNextPage && (
                            <p className='type-secondary p-1.5'>No link types match.</p>
                        )}

                        {rows.map(({ hop }, index) => {
                            const key = Hop.getKey(hop)

                            return (
                                <HopRow
                                    key={key}
                                    index={index}
                                    name={hop.name}
                                    source={types[hop.source]}
                                    target={types[hop.target]}
                                    active={index === activeIndex}
                                    checked={chosen.has(key)}
                                    onActive={() => onActive(index)}
                                    onToggle={() => onToggle(hop)}
                                />
                            )
                        })}
                    </>
                )}
            </Pagination.QueryResult>
        </div>
    )
}



interface HopRowProps {
    index:    number
    name:     string
    source:   Wayfinder.Type
    target:   Wayfinder.Type
    active:   boolean
    checked:  boolean
    onActive: () => void
    onToggle: () => void
}



function HopRow({ index, name, source, target, active, checked, onActive, onToggle }: HopRowProps) {
    return (
        <label
            data-index={index}
            onMouseMove={onActive}
            onFocus={onActive}
            className={cn(
                'flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 text-sm',
                active && 'bg-highlight text-highlight-foreground',
            )}
        >
            <Checkbox
                aria-label={`${name}, ${source.name} to ${target.name}`}
                checked={checked}
                onCheckedChange={onToggle}
            />
            <span className='flex shrink-0 items-center gap-1'>
                <ObjectTypeIcon ui={source.ui} size={20} />
                <Icon name='arrow-right' size={12} className={cn(!active && 'text-muted-foreground')} />
                <ObjectTypeIcon ui={target.ui} size={20} />
            </span>
            <span className='min-w-0 flex-1 truncate'>{name}</span>
        </label>
    )
}
