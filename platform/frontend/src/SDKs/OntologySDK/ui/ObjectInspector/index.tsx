import { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Copyable } from '@/components/Copyable'
import { Detail, Details } from '@/components/Details'
import { ErrorNotice } from '@/components/ErrorNotice'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ObjectInstanceIcon, ObjectTypeIcon } from '../OntologyIcons'
import { Properties } from './Properties'
import { InspectorSkeleton } from './Skeleton'

import OObject    = Ontology.Object
import ObjectType = Ontology.ObjectType

interface Props {
    rid:              OObject.Rid
    headerClassName?: string

    // False where what's around it already says which object it is.
    hasHeader?: boolean
}



// One object: what it is, then its properties, which scroll on their own when it's given a height. It always fills that
// height, loaded or not, so what comes after it stays in place.
export function ObjectInspector({ rid, headerClassName, hasHeader = true }: Props) {

    const [, [type, object]] = OntologySDK.useWith(
        () => null,
        query => [
            query.objectType.get(OObject.getTypeRid(rid)),
            query.object.get(rid),
        ],
    )

    function handleRetry() {
        if (type.isError)
            void type.refetch()

        if (object.isError)
            void object.refetch()
    }

    if (type.isError || object.isError)
        return (
            <div className={cn('flex-1 p-4', headerClassName)}>
                <ErrorNotice error={type.error ?? object.error} />
                <Button size='sm' icon='refresh' onClick={handleRetry}>Retry</Button>
            </div>
        )

    if (type.isPending || object.isPending)
        return <InspectorSkeleton headerClassName={headerClassName} hasHeader={hasHeader} />

    if (!object.data)
        return <p className={cn('type-secondary flex-1 p-4', headerClassName)}>Object unavailable</p>

    return (
        <section className='flex min-h-0 flex-1 flex-col'>
            {hasHeader && (
                <>
                    <Header object={object.data} type={type.data} className={headerClassName} />
                    <Identity object={object.data} type={type.data} />
                </>
            )}
            <Properties key={rid} object={object.data} type={type.data} hasKey={!hasHeader} />
        </section>
    )
}



interface HeaderProps {
    object:     OObject
    type:       ObjectType
    className?: string
}



function Header({ object, type, className }: HeaderProps) {
    return (
        <header className={cn('flex items-center gap-3 border-b p-4', className)}>
            <ObjectInstanceIcon ui={type.ui} size={40} />
            <h3 className='type-section-title min-w-0 flex-1 wrap-anywhere'>
                {object.title || OObject.getPrimaryKey(object.rid)}
            </h3>
        </header>
    )
}



// What makes it this object: its type and its key.
function Identity({ object, type }: Pick<HeaderProps, 'object' | 'type'>) {
    return (
        <Details className='shrink-0 items-center border-b p-4'>
            <Detail label='Object type'>
                <span className='flex items-center gap-2'>
                    <ObjectTypeIcon ui={type.ui} size={20} />
                    <span className='truncate'>{type.name}</span>
                </span>
            </Detail>
            <Detail label='Primary key'>
                <Copyable value={OObject.getPrimaryKey(object.rid)} what='Primary key' />
            </Detail>
        </Details>
    )
}
