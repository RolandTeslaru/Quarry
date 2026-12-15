import type { Ref } from 'react'
import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import type { Ontology } from '@quarry/shared/domain'
import { ErrorNotice } from '@/components/ErrorNotice'
import { NextPage } from '@/components/NextPage'
import { InitializationStatus } from '../InitializationStatus'
import { TypeIcon } from '../TypeIcon'

// The first page's shape while it loads.
const SKELETON_ROWS = [0, 1, 2, 3, 4, 5]

type MetasRequest = UseInfiniteQueryResult<InfiniteData<Ontology.API.ObjectType.Meta.List.Response>>

interface Props {
    ref:         Ref<HTMLDivElement>
    request:     MetasRequest
    metas:       Ontology.ObjectType.Meta[]
    activeIndex: number
    selectedRid: string
    onActive:    (index: number) => void
    onChoose:    (meta: Ontology.ObjectType.Meta) => void
}

// A row per meta: the active one tinted, the chosen one ticked; reaching the end asks for the next page.
export function MetaList({ ref, request, metas, activeIndex, selectedRid, onActive, onChoose }: Props) {
    if (request.isPending)
        return (
            <div className='flex flex-col gap-1 border-r p-1.5'>
                {SKELETON_ROWS.map(row => <Skeleton key={row} className='h-8' />)}
            </div>
        )

    if (request.error)
        return (
            <div className='border-r p-3'>
                <ErrorNotice error={request.error} />
            </div>
        )

    if (metas.length === 0)
        return <p className='border-r p-3 text-sm text-muted-foreground'>No object types match.</p>

    return (
        <div ref={ref} role='listbox' aria-label='Object types' className='flex min-h-0 flex-col overflow-y-auto border-r p-1.5'>
            {metas.map((meta, index) => (
                <button
                    key={meta.rid}
                    type='button'
                    role='option'
                    data-index={index}
                    aria-selected={meta.rid === selectedRid}
                    onMouseMove={() => onActive(index)}
                    onClick={() => onChoose(meta)}
                    className={cn(
                        'flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm',
                        index === activeIndex && 'bg-highlight text-highlight-foreground',
                    )}
                >
                    <TypeIcon ui={meta.ui} size={20} />
                    <span className='min-w-0 flex-1 truncate'>{meta.name}</span>
                    <InitializationStatus status={meta.initialization} />
                    {meta.rid === selectedRid && <Icon name='tick' size={14} className='shrink-0 text-primary' />}
                </button>
            ))}

            <NextPage request={request} />
        </div>
    )
}
