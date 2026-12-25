import type { Ref } from 'react'
import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query'
import { Ontology } from '@quarry/shared/domain'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ListView } from '@/components/ListView'
import { NextPage } from '@/components/NextPage'

import Wayfinder = Ontology.Wayfinder
import Hop       = Ontology.Wayfinder.Hop

export interface Row {
    hop:      Hop.Details
    linkType: Ontology.LinkType
}

interface Props {
    ref:         Ref<HTMLDivElement>
    request:     UseInfiniteQueryResult<InfiniteData<Ontology.API.LinkType.Search.Response>>
    types:       Wayfinder.Relationships['types']
    rows:        Row[]
    activeIndex: number
    chosen:      ReadonlySet<string>
    onActive:    (index: number) => void
    onToggle:    (hop: Hop.Details) => void
}



export function LinkTypeList({ ref, request, types, rows, activeIndex, chosen, onActive, onToggle }: Props) {

    if (request.isPending)
        return (
            <div className='border-r p-1.5'>
                <ListView.Skeleton
                    checkbox
                    striped={false}
                    count={6}
                    iconClassName='h-5 w-14'
                    aria-label='Loading link types'
                />
            </div>
        )

    if (request.error)
        return (
            <div className='border-r p-3'>
                <ErrorNotice error={request.error} />
            </div>
        )

    if (rows.length === 0 && !request.hasNextPage)
        return <p className='type-secondary border-r p-3'>No link types match.</p>

    return (
        <div
            ref={ref}
            role='group'
            aria-label='Link types'
            className='flex min-h-0 flex-col overflow-y-auto border-r p-1.5'
        >
            {rows.map(({ hop }, index) => {
                const key    = Hop.getKey(hop)
                const active = index === activeIndex

                return (
                    <label
                        key={key}
                        data-index={index}
                        onMouseMove={() => onActive(index)}
                        onFocus={() => onActive(index)}
                        className={cn(
                            'flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 text-sm',
                            active && 'bg-highlight text-highlight-foreground',
                        )}
                    >
                        <Checkbox
                            aria-label={`${hop.name}, ${types[hop.source].name} to ${types[hop.target].name}`}
                            checked={chosen.has(key)}
                            onCheckedChange={() => onToggle(hop)}
                        />
                        <span className='flex shrink-0 items-center gap-1'>
                            <ObjectTypeIcon ui={types[hop.source].ui} size={20} />
                            <Icon name='arrow-right' size={12} className={cn(!active && 'text-muted-foreground')} />
                            <ObjectTypeIcon ui={types[hop.target].ui} size={20} />
                        </span>
                        <span className='min-w-0 flex-1 truncate'>{hop.name}</span>
                    </label>
                )
            })}

            <NextPage request={request} />
        </div>
    )
}
