import { useState } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { SearchInput } from '@quarry/standard-ui/foundations/searchInput'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { IndexationNotice } from '@/SDKs/OntologySDK/ui/IndexationStatus'
import { PropertyTypeIcon } from '@/SDKs/OntologySDK/ui/PropertyTypeIcon'
import { ObjectTypeIcon } from '@/SDKs/OntologySDK/ui/OntologyIcons'
import { Copyable } from '@/components/Copyable'
import { ErrorNotice } from '@/components/ErrorNotice'

import ObjectType = Ontology.ObjectType

interface Props {
    types:     Record<ObjectType.Rid, ObjectType.Meta> | undefined
    selected:  ObjectType.Rid | null
    onExample: (type: ObjectType.Meta) => void
    empty:     boolean
}



export function SchemaBrowser({ types, selected, onExample, empty }: Props) {

    const [search, setSearch] = useState('')
    const [rid, setRid]       = useState(selected)

    const [, [schema]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType.get(rid)],
    )

    const visible = Object.values(types ?? {}).filter(type =>
        type.apiName.toLowerCase().includes(search.toLowerCase()),
    )

    return (
        <section className='flex flex-col gap-3 p-4'>
            <h2 className='type-section-title'>Object types</h2>
            <SearchInput size='sm' placeholder='Find a type…' aria-label='Find a type' onSearch={setSearch} />

            {visible.map(type => (
                <div key={type.rid} className='rounded-md border bg-surface'>
                    <Button
                        variant='minimal'
                        className='h-auto w-full justify-start gap-2 p-2'
                        aria-expanded={rid === type.rid}
                        onClick={() => setRid(rid === type.rid ? null : type.rid)}
                        endIcon={rid === type.rid ? 'chevron-up' : 'chevron-down'}
                    >
                        <ObjectTypeIcon ui={type.ui} />
                        <span className='flex-1 truncate text-left'>{type.apiName}</span>
                    </Button>

                    {rid === type.rid && (
                        <div className='flex flex-col gap-2 border-t p-3'>
                            <IndexationNotice objectTypeRid={type.rid} />

                            {empty && (
                                <Button size='sm' icon='code' onClick={() => onExample(type)}>
                                    Start query
                                </Button>
                            )}

                            {schema.isPending && <Skeleton className='h-24' />}
                            <ErrorNotice error={schema.error} />

                            {schema.data && Object.entries(schema.data.properties).map(([name, property]) => (
                                <div key={name} className='flex items-center gap-2'>
                                    <PropertyTypeIcon type={property.type} />
                                    <Copyable value={`"${name}"`} what='Property name' />
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            ))}

            {visible.length === 0 && <p className='type-secondary'>No matching object types.</p>}
        </section>
    )
}
