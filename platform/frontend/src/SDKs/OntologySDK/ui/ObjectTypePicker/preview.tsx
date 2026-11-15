import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Icon } from '@quarry/standard-ui/icons'
import type { Ontology } from '@quarry/shared/domain'
import { ErrorNotice } from '@/components/ErrorNotice'
import { OntologySDK } from '../../sdk'
import { PropertyTypeIcon } from '../PropertyTypeIcon'
import { TypeIcon } from '../TypeIcon'

interface Props {
    rid: Ontology.ObjectType.Rid | null
}

/** The active object type in full: its names, description and properties, read only for the one being looked at. */
export function Preview({ rid }: Props) {
    const [, [objectTypeRequest]] = OntologySDK.useWith(
        () => null,
        query => [{ ...query.objectType(rid as Ontology.ObjectType.Rid), enabled: rid !== null }],
    )

    if (rid === null)
        return <div className='bg-muted/30' />

    if (objectTypeRequest.isPending)
        return (
            <div className='flex flex-col gap-3 bg-muted/30 p-3'>
                <Skeleton className='h-8 w-2/3' />
                <Skeleton className='h-4 w-1/2' />
                <Skeleton className='h-32' />
            </div>
        )

    if (objectTypeRequest.error)
        return <div className='bg-muted/30 p-3'><ErrorNotice error={objectTypeRequest.error} /></div>

    const objectType = objectTypeRequest.data

    return (
        <div className='flex min-h-0 flex-col gap-3 overflow-y-auto bg-muted/30 p-3'>
            <div className='flex items-center gap-2.5'>
                <TypeIcon ui={objectType.ui} size={32} />
                <div className='flex min-w-0 flex-col'>
                    <span className='truncate text-sm font-medium'>{objectType.name}</span>
                    <span className='truncate text-xs text-muted-foreground'>{objectType.apiName}</span>
                </div>
            </div>

            {objectType.description
                ? <p className='text-xs text-muted-foreground'>{objectType.description}</p>
                : <p className='text-xs text-muted-foreground italic'>No description</p>}

            <section className='flex flex-col rounded-md border bg-background'>
                <h3 className='border-b px-2.5 py-1.5 text-xs font-medium text-muted-foreground'>
                    Properties ({Object.keys(objectType.properties).length})
                </h3>

                {Object.keys(objectType.properties).map(apiName => (
                    <div key={apiName} className='flex h-8 items-center gap-2 px-2.5 text-sm'>
                        <PropertyTypeIcon type={objectType.properties[apiName].type} />
                        <span className='min-w-0 flex-1 truncate'>{objectType.properties[apiName].displayName}</span>
                        {apiName === objectType.primaryKey && <Icon name='key' size={12} aria-label='Primary key' className='shrink-0 text-muted-foreground' />}
                        {apiName === objectType.titleProperty && <Icon name='bookmark' size={12} aria-label='Title' className='shrink-0 text-muted-foreground' />}
                    </div>
                ))}
            </section>
        </div>
    )
}
