import { useState } from 'react'
import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Icon } from '@quarry/standard-ui/icons'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ObjectInspector } from '../ObjectInspector'
import { ObjectPreview } from '../objects/ObjectPreview'
import { ObjectTypeIcon } from '../OntologyIcons'

import Link       = Ontology.Link
import OObject    = Ontology.Object
import ObjectType = Ontology.ObjectType

interface Props {
    link: Link
    name: string

    // What's known of the two objects it joins. One that can't be read is missing.
    items: Record<OObject.Rid, OObject.Meta>
    types: Record<ObjectType.Rid, ObjectType.Meta>

    // Starts with the properties shown, when the link has an object of its own.
    defaultOpen?: boolean
    onInspect:    (rid: OObject.Rid) => void
}



// One link: what it joins, and the object it's stored in, if it has one.
export function LinkInspector({ link, name, items, types, defaultOpen = false, onInspect }: Props) {

    const { from, to, intermediary } = link

    return (
        <section className='flex flex-col border-b last:border-b-0'>
            {/* Read downwards, as the link type selector's rows are read across. */}
            <div className='flex flex-col items-start gap-1.5 p-4'>
                <End rid={from} items={items} types={types} onInspect={onInspect} />
                <DownArrow />

                <div className='flex items-center gap-2 py-1'>
                    <Icon name='link' classic className='w-5 shrink-0 text-muted-foreground' />
                    <h3 className='text-sm font-semibold'>{name}</h3>
                </div>

                <DownArrow />
                <End rid={to} items={items} types={types} onInspect={onInspect} />
            </div>

            {intermediary && <BackingObject rid={intermediary.objectRid} defaultOpen={defaultOpen} />}
        </section>
    )
}



// Under the icons, which are as wide.
function DownArrow() {
    return <Icon name='arrow-down' size={12} className='w-5 shrink-0 text-muted-foreground' />
}



interface EndProps extends Pick<Props, 'items' | 'types' | 'onInspect'> {
    rid: OObject.Rid
}



function End({ rid, items, types, onInspect }: EndProps) {

    const item = items[rid]
    const type = types[OObject.getTypeRid(rid)]

    if (!item || !type)
        return <span className='wrap-anywhere'>{OObject.getPrimaryKey(rid)}</span>

    return (
        <Button
            variant='minimal' className='-ml-1.5 h-auto max-w-full justify-start gap-2 px-1.5 py-1 font-normal'
            title={type.name}
            onClick={() => onInspect(rid)}
        >
            <ObjectPreview item={item} ui={type.ui} size={20} />
        </Button>
    )
}



interface BackingObjectProps {
    rid:         OObject.Rid
    defaultOpen: boolean
}



// The object that stores the link. Its title would only say again what the link joins, so it's known by its type.
function BackingObject({ rid, defaultOpen }: BackingObjectProps) {

    // Loaded when it's opened: a line on a graph can stand for hundreds of links.
    const [isOpen, setIsOpen] = useState(defaultOpen)

    const [, [{ data: type }]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType.get(OObject.getTypeRid(rid))],
    )

    return (
        <div className='flex flex-col'>
            <div className='flex items-center gap-2 px-4 pb-4'>
                <span className='type-secondary shrink-0'>Backing object type</span>

                {!type && <Skeleton className='h-3 w-24 bg-foreground/10' />}
                {type && (
                    <>
                        <ObjectTypeIcon ui={type.ui} size={20} />
                        <span className='type-body truncate'>{type.name}</span>
                    </>
                )}

                {!isOpen && (
                    <Button
                        size='xs' variant='minimal' icon='chevron-down' className='-mr-1.5 ml-auto'
                        onClick={() => setIsOpen(true)}
                    >
                        Show properties
                    </Button>
                )}
            </div>

            {isOpen && (
                <div className='border-t'>
                    <ObjectInspector rid={rid} hasHeader={false} />
                </div>
            )}
        </div>
    )
}
