import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import { cn } from '@quarry/standard-ui/utils/cn'
import type { Ontology } from '@quarry/shared/domain'
import { ErrorNotice } from '@/components/ErrorNotice'
import { OntologySDK } from '../../sdk'
import { PropertyTypeIcon } from '../PropertyTypeIcon'
import { ObjectTypeIcon } from '../OntologyIcons'

interface Props {
    rid: Ontology.ObjectType.Rid
}

export function Preview({ rid }: Props) {
    const [, [objectTypeRequest]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType.get(rid)],
    )

    if (objectTypeRequest.isPending)
        return <PreviewSkeleton />

    if (objectTypeRequest.error)
        return (
            <div className='bg-muted/30 p-3'>
                <ErrorNotice error={objectTypeRequest.error} />
            </div>
        )

    const objectType = objectTypeRequest.data

    return (
        <div className='flex min-h-0 flex-col overflow-y-auto bg-muted/30'>
            <div className='flex flex-col gap-3 p-3'>
                <div className='flex items-center gap-2.5'>
                    <ObjectTypeIcon ui={objectType.ui} size={32} />
                    <div className='flex min-w-0 flex-col'>
                        <h2 className='truncate text-sm font-medium'>{objectType.name}</h2>
                        <span className='truncate text-xs text-muted-foreground'>{objectType.apiName}</span>
                    </div>
                </div>

                {objectType.description
                    ? <p className='text-xs text-muted-foreground'>{objectType.description}</p>
                    : <p className='text-xs text-muted-foreground italic'>No description</p>}
            </div>

            <section className='flex flex-col border-t'>
                <h3 className='px-3 py-1.5 type-column-header'>
                    Properties ({Object.keys(objectType.properties).length})
                </h3>

                {Object.entries(objectType.properties).map(([apiName, property]) => (
                    <div key={apiName} className='flex h-8 items-center gap-2 px-3 text-sm'>
                        <PropertyTypeIcon type={property.type} />
                        <span className='min-w-0 flex-1 truncate'>{property.displayName}</span>
                        {apiName === objectType.primaryKey && <RoleMarker icon='key' label='Primary key' />}
                        {apiName === objectType.titleProperty && <RoleMarker icon='bookmark' label='Title' />}
                    </div>
                ))}
            </section>
        </div>
    )
}



const PROPERTY_WIDTHS = ['w-16', 'w-24', 'w-20', 'w-28', 'w-14', 'w-32']



// The same layout in grey, with a three-line description, so little moves when the type arrives.
function PreviewSkeleton() {
    return (
        <div aria-busy aria-label='Loading preview' className='flex min-h-0 flex-col overflow-hidden bg-muted/30'>
            <div className='flex flex-col gap-3 p-3'>
                <div className='flex h-9 items-center gap-2.5'>
                    <Skeleton className='size-8 bg-foreground/10' />
                    <div className='flex flex-col gap-1.5'>
                        <Skeleton className='h-3 w-32 bg-foreground/10' />
                        <Skeleton className='h-2.5 w-20 bg-foreground/10' />
                    </div>
                </div>

                <div className='flex h-12 flex-col justify-around'>
                    <Skeleton className='h-2.5 bg-foreground/10' />
                    <Skeleton className='h-2.5 bg-foreground/10' />
                    <Skeleton className='h-2.5 w-3/5 bg-foreground/10' />
                </div>
            </div>

            <div className='flex flex-col border-t'>
                <div className='flex h-7 items-center px-3'>
                    <Skeleton className='h-2.5 w-20 bg-foreground/10' />
                </div>

                {PROPERTY_WIDTHS.map(width => (
                    <div key={width} className='flex h-8 items-center gap-2 px-3'>
                        <Skeleton className='size-5 bg-foreground/10' />
                        <Skeleton className={cn('h-3 bg-foreground/10', width)} />
                    </div>
                ))}
            </div>
        </div>
    )
}



interface RoleMarkerProps {
    icon:  IconName
    label: string
}

/** What a property is to its object type — its primary key, its title — at the end of its row. */
function RoleMarker({ icon, label }: RoleMarkerProps) {
    return (
        <Icon
            name={icon}
            size={12}
            aria-label={label}
            className='shrink-0 text-muted-foreground'
        />
    )
}
