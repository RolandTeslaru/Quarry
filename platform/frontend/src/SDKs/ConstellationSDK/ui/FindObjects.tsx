import { useState } from 'react'
import { type Constellation, Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { Icon } from '@quarry/standard-ui/icons'
import { IndexationNotice } from '@/SDKs/OntologySDK/ui/IndexationStatus'
import { ObjectTypePicker } from '@/SDKs/OntologySDK/ui/ObjectTypePicker'
import { ObjectInstanceIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { FIRST_PAGE } from '@/SDKs/OntologySDK/queries'
import { useObjectSearch } from '@/SDKs/OntologySDK/ui/ObjectSearch/useObjectSearch'
import { ErrorNotice } from '@/components/ErrorNotice'
import { ListView } from '@/components/ListView'
import { Pagination } from '@/components/Pagination'
import { getNodesByObject } from '../selectors'
import { ConstellationSDK } from '../sdk'

import Wayfinder = Ontology.Wayfinder

interface Props {
    rid:       Constellation.Rid
    onSelect:  (object: Ontology.Object.Reference) => void
    onInspect: () => void
}



export function FindObjects({ rid, onSelect, onInspect }: Props) {

    const nodes = ConstellationSDK.useStore(state => state.documents[rid].nodes)
    const added = getNodesByObject(nodes)

    const [text, setText]     = useState('')
    const [type, setType]     = useState<Ontology.ObjectType.Rid | null>(null)
    const [offset, setOffset] = useState(0)

    const filters: Ontology.Quicksearch.Filter[] = []

    if (type)
        filters.push({
            type: 'objectType',
            rids: [type],
        })

    const page = {
        ...FIRST_PAGE,
        offset,
    }

    const { results, types } = useObjectSearch({
        text,
        filters,
        page,
    })

    const data = results.data
    const live = new Set(data?.objectTypeRids)



    function selectType(objectTypeRid: Ontology.ObjectType.Rid | null) {
        setType(objectTypeRid)
        setOffset(0)
    }



    function choose(object: Ontology.Object.Reference) {
        if (added[Wayfinder.key(object)]) {
            onSelect(object)
            onInspect()
        }
        else {
            ConstellationSDK.actions.graph.add(rid, object)
        }
    }

    return (
        <>
            <div className='flex shrink-0 flex-col gap-2 border-b p-3'>
                <SearchInput
                    placeholder='Search objects…'
                    aria-label='Search objects'
                    onSearch={value => {
                        setText(value)
                        setOffset(0)
                    }}
                />

                <div className='flex items-center gap-1'>
                    <ObjectTypePicker
                        aria-label='Object type'
                        placeholder='All object types'
                        value={type ?? ''}
                        onChange={selectType}
                        disabled={!data}
                        include={rid => live.has(rid)}
                    />

                    {type && (
                        <Button
                            variant='minimal'
                            icon='cross'
                            aria-label='Clear object type filter'
                            onClick={() => selectType(null)}
                        />
                    )}
                </div>

                {type && <IndexationNotice objectTypeRid={type} />}
            </div>

            <div className='flex items-center justify-between px-3 py-2'>
                <span className='type-column-header'>Results</span>
                <Button
                    size='xs'
                    variant='minimal'
                    icon='key'
                    onClick={() => ConstellationSDK.dialogs.object.openAdd({ rid })}
                >
                    Add by key
                </Button>
            </div>

            <div key={offset} className='min-h-0 flex-1 overflow-y-auto px-2 pb-2'>
                {results.isPending && (
                    <ListView.Skeleton
                        striped={false}
                        secondary
                        aria-label='Loading objects'
                        count={page.limit}
                        rowClassName='h-13 gap-2.5'
                        iconClassName='size-8'
                    />
                )}
                {results.isError && (
                    <>
                        <ErrorNotice error={results.error} />
                        <Button icon='refresh' onClick={() => void results.refetch()}>Retry</Button>
                    </>
                )}
                {data?.items.length === 0 && <p className='type-secondary p-3'>No matching objects.</p>}

                {data?.items.map(({ object, title }) => {
                    const key  = Wayfinder.key(object)
                    const meta = types.data?.[object.objectTypeRid]

                    return (
                        <Button
                            key={key}
                            variant='minimal'
                            className='group h-auto w-full justify-start gap-2.5 px-2 py-2 text-left'
                            onClick={() => choose(object)}
                        >
                            {meta && <ObjectInstanceIcon ui={meta.ui} size={32} />}
                            <span className='flex min-w-0 flex-1 flex-col'>
                                <span className='truncate'>{title}</span>
                                <span className='truncate type-secondary'>{meta?.name} · {object.primaryKey}</span>
                            </span>
                            {added[key]
                                ? <Icon name='tick' className='text-primary' aria-label='On canvas' />
                                : <Icon name='plus' className='text-muted-foreground group-hover:text-foreground' />}
                        </Button>
                    )
                })}
            </div>

            {!results.isError && (
                <Pagination
                    {...page}
                    nextOffset={data?.nextOffset}
                    onPage={setOffset}
                />
            )}
        </>
    )
}
