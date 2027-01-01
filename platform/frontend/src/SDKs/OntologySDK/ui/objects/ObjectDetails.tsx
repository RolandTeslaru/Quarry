import { useState } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Copyable } from '@/components/Copyable'
import { ObjectProperties } from './ObjectProperties'

interface Props {
    object: Ontology.Object | null
    type:   Ontology.ObjectType
}



// An object's key and properties, with the empty ones folded away.
export function ObjectDetails({ object, type }: Props) {

    const [showEmpty, setShowEmpty] = useState(false)

    if (!object)
        return <p className='type-secondary'>Object unavailable</p>

    const primaryKey = Ontology.Object.getPrimaryKey(object.rid)

    const properties: Ontology.Object['properties'] = {}
    let empty = 0

    for (const [name, value] of Object.entries(object.properties)) {
        if (name === type.primaryKey || name === type.titleProperty)
            continue

        if (value === null) {
            empty += 1
            if (!showEmpty)
                continue
        }

        properties[name] = value
    }

    return (
        <>
            {object.title && object.title !== primaryKey && (
                <Copyable value={primaryKey} what='Primary key' />
            )}

            <ObjectProperties
                properties={properties}
                definitions={type.properties}
                className='grid-cols-1 gap-y-0.5 border-t pt-3 [&>dt:not(:first-child)]:mt-2'
            />

            {empty > 0 && (
                <Button
                    size='xs'
                    variant='minimal'
                    icon={showEmpty ? 'chevron-up' : 'chevron-down'}
                    className='-ml-1.5 self-start'
                    aria-expanded={showEmpty}
                    onClick={() => setShowEmpty(open => !open)}
                >
                    {showEmpty ? 'Hide' : 'Show'} empty properties ({empty})
                </Button>
            )}
        </>
    )
}
