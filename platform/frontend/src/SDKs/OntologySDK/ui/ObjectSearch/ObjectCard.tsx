import type { Ontology } from '@quarry/shared/domain'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { ErrorNotice } from '@/components/ErrorNotice'
import { OntologySDK } from '../../sdk'
import { ObjectInstanceIcon } from '../OntologyIcons'
import { InspectorProperties } from './ObjectInspector'

interface Props {
    item: Ontology.Object.Instance
    type: Ontology.Wayfinder.Type
}



export function ObjectCard({ item, type }: Props) {

    const [, [request]] = OntologySDK.useWith(
        () => null,
        query => [query.objectType(type.rid)],
    )

    return (
        <div className='flex max-h-96 flex-col gap-3 overflow-y-auto'>
            <div className='flex items-center gap-2'>
                <ObjectInstanceIcon ui={type.ui} size={28} />
                <div className='min-w-0'>
                    <p className='type-label wrap-anywhere'>{item.title}</p>
                    <p className='type-secondary'>{type.name}</p>
                </div>
            </div>

            {request.isPending && <Skeleton className='h-32' />}
            {request.isError && <ErrorNotice error={request.error} />}
            {request.data && <InspectorProperties item={item} type={request.data} />}
        </div>
    )
}
