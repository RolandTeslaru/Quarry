import type { Ontology } from '@quarry/shared/domain'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { ObjectInstanceInput } from '@/SDKs/OntologySDK/ui/ObjectInstanceInput'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'
import { ErrorNotice } from '@/components/ErrorNotice'

interface Props {
    types:    Set<Ontology.ObjectType.Rid>
    objects:  Ontology.Object.Reference[]
    onChange: (objects: Ontology.Object.Reference[]) => void
}



export function ObjectIntersection({ types, objects, onChange }: Props) {

    const [, [selection]] = OntologySDK.useWith(
        () => null,
        query => [query.wayfinder.objects({ starts: objects })],
    )

    if (selection.isLoading)
        return <Skeleton className='h-8 w-full' />

    if (selection.isError)
        return <ErrorNotice error={selection.error} />

    return (
        <ObjectInstanceInput
            multiple
            className='w-full'
            aria-label='Specific objects'
            placeholder='Specific objects…'
            disabled={!types.size}
            value={selection.data?.items ?? []}
            filters={[{
                type: 'objectType',
                rids: [...types],
            }]}
            onChange={instances => onChange(instances.map(instance => instance.object))}
        />
    )
}
