import { useState } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { DialogSDK } from '@quarry/standard-ui/SDKs/DialogSDK'
import { Button } from '@quarry/standard-ui/foundations/button'
import { NonIdealState } from '@quarry/standard-ui/foundations/nonIdealState'
import { ScrollArea } from '@quarry/standard-ui/foundations/scrollArea'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Copyable } from '@/components/Copyable'
import { ErrorNotice } from '@/components/ErrorNotice'
import { OntologySDK } from '../../sdk'
import { ObjectInstanceIcon } from '../OntologyIcons'
import { ObjectProperties } from './ObjectProperties'



export function ObjectInspector({ item }: { item: Ontology.Object.Instance | null }) {

    const [, [type]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType(item?.object.objectTypeRid ?? null)],
    )

    if (!item)
        return <NonIdealState icon='properties' description='Click an object to inspect its properties.' />

    if (type.isPending)
        return <Skeleton className='m-4 h-48' />

    if (type.isError)
        return (
            <div className='p-4'>
                <ErrorNotice error={type.error} />
                <Button size='sm' icon='refresh' onClick={() => void type.refetch()}>Retry</Button>
            </div>
        )

    return (
        <ScrollArea.Root key={Ontology.Object.Reference.getKey(item.object)} className='min-h-0 flex-1'>
            <div className='flex flex-col gap-3 p-4'>
                <DialogSDK.SplitTemplate.Header>
                    <ObjectInstanceIcon ui={type.data.ui} size={32} />
                    <div className='min-w-0'>
                        <span className='type-secondary'>{type.data.name}</span>
                        <DialogSDK.SplitTemplate.Title>
                            <span className='wrap-anywhere'>{item.title || item.object.primaryKey}</span>
                        </DialogSDK.SplitTemplate.Title>
                    </div>
                </DialogSDK.SplitTemplate.Header>

                <InspectorProperties item={item} type={type.data} />
            </div>
        </ScrollArea.Root>
    )
}

interface PropertiesProps {
    item: Ontology.Object.Instance
    type: Ontology.ObjectType
}



export function InspectorProperties({ item, type }: PropertiesProps) {

    const [showEmpty, setShowEmpty] = useState(false)

    const properties: Ontology.Object.Instance['properties'] = {}
    let empty = 0

    for (const [name, value] of Object.entries(item.properties)) {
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
            {item.title && item.title !== item.object.primaryKey && (
                <Copyable value={item.object.primaryKey} what='Primary key' />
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
