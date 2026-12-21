import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { Icon, type IconName } from '@quarry/standard-ui/icons'
import type { Ontology } from '@quarry/shared/domain'
import { ErrorNotice } from '@/components/ErrorNotice'
import { OntologySDK } from '../../sdk'
import { PropertyTypeIcon } from '../PropertyTypeIcon'
import { ObjectTypeIcon } from '../OntologyIcons'

interface Props {
    rid: Ontology.ObjectType.Rid | null
}

/** The active object type in full: its names, description and properties, read only for the one being looked at. */
export function Preview({ rid }: Props) {
    const [, [objectTypeRequest]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType(rid)],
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
        return (
            <div className='bg-muted/30 p-3'>
                <ErrorNotice error={objectTypeRequest.error} />
            </div>
        )

    const objectType = objectTypeRequest.data

    return (
        <div className='flex min-h-0 flex-col gap-3 overflow-y-auto bg-muted/30 p-3'>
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

            <section className='flex flex-col rounded-md border bg-background'>
                <h3 className='border-b px-2.5 py-1.5 type-column-header'>
                    Properties ({Object.keys(objectType.properties).length})
                </h3>

                {Object.entries(objectType.properties).map(([apiName, property]) => (
                    <div key={apiName} className='flex h-8 items-center gap-2 px-2.5 text-sm'>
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
