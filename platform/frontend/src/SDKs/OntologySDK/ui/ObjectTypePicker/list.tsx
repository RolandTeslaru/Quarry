import type { Ref } from 'react'
import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query'
import type { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Checkbox } from '@quarry/standard-ui/foundations/checkbox'
import { Icon } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ListView } from '@/components/ListView'
import { NextPage } from '@/components/NextPage'
import { InitializationStatus } from '../InitializationStatus'
import { ObjectTypeIcon } from '../OntologyIcons'

type MetasRequest = UseInfiniteQueryResult<InfiniteData<Ontology.API.ObjectType.Meta.List.Response>>

interface Props {
    ref:         Ref<HTMLDivElement>
    request:     MetasRequest
    metas:       Ontology.ObjectType.Meta[]
    activeIndex: number
    value:       string | ReadonlySet<Ontology.ObjectType.Rid>
    onActive:    (index: number) => void
    onChoose:    (rid: Ontology.ObjectType.Rid) => void
}



export function MetaList({ ref, request, metas, activeIndex, value, onActive, onChoose }: Props) {

    const multiple = typeof value !== 'string'

    if (request.isPending)
        return (
            <div className='border-r p-1.5'>
                <ListView.Skeleton
                    striped={false}
                    count={6}
                    checkbox={multiple}
                    iconClassName='size-5'
                    aria-label='Loading object types'
                />
            </div>
        )

    if (request.error)
        return (
            <div className='border-r p-3'>
                <ErrorNotice error={request.error} />
            </div>
        )

    if (metas.length === 0 && !request.hasNextPage)
        return <p className='border-r p-3 type-secondary'>No object types match.</p>

    return (
        <div
            ref={ref}
            role={multiple ? 'group' : 'listbox'}
            aria-label='Object types'
            className='flex min-h-0 flex-col overflow-y-auto border-r p-1.5'
        >
            {metas.map((meta, index) => {
                const props = {
                    'data-index': index,
                    onMouseMove:  () => onActive(index),
                    onFocus:      () => onActive(index),
                    className:    cn(
                        'flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm font-normal',
                        index === activeIndex && 'bg-highlight text-highlight-foreground',
                    ),
                }

                const content = (
                    <>
                        <ObjectTypeIcon ui={meta.ui} size={20} />
                        <span className='min-w-0 flex-1 truncate'>{meta.name}</span>
                        <InitializationStatus status={meta.initialization} />
                    </>
                )

                if (multiple)
                    return (
                        <label key={meta.rid} {...props}>
                            <Checkbox
                                aria-label={meta.name}
                                checked={value.has(meta.rid)}
                                onCheckedChange={() => onChoose(meta.rid)}
                            />
                            {content}
                        </label>
                    )

                return (
                    <Button
                        key={meta.rid}
                        {...props}
                        variant='minimal'
                        role='option'
                        aria-selected={meta.rid === value}
                        onClick={() => onChoose(meta.rid)}
                    >
                        {content}
                        {meta.rid === value && <Icon name='tick' size={14} className='shrink-0 text-primary' />}
                    </Button>
                )
            })}

            <NextPage request={request} />
        </div>
    )
}
