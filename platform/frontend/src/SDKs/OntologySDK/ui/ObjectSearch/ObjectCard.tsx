import type { Ontology } from '@quarry/shared/domain'
import { Skeleton } from '@quarry/standard-ui/foundations/skeleton'
import { ErrorNotice } from '@/components/ErrorNotice'
import { OntologySDK } from '../../sdk'
import { ObjectInstanceIcon } from '../OntologyIcons'
import { InspectorProperties } from './ObjectInspector'

interface Props {
    item: Ontology.Object.Meta
    type: Ontology.ObjectType.Meta
}



export function ObjectCard({ item, type }: Props) {

    const [, [definition, object]] = OntologySDK.useWith(
        () => null,
        query => [
            query.objectType.get(type.rid),
            query.object.get(item.rid),
        ],
    )

    const error   = definition.error ?? object.error
    const pending = definition.isPending || object.isPending

    return (
        <div className='flex max-h-96 flex-col gap-3 overflow-y-auto'>
            <div className='flex items-center gap-2'>
                <ObjectInstanceIcon ui={type.ui} size={28} />
                <div className='min-w-0'>
                    <p className='type-label wrap-anywhere'>{item.title}</p>
                    <p className='type-secondary'>{type.name}</p>
                </div>
            </div>

            <ErrorNotice error={error} />
            {pending && !error && <Skeleton className='h-32' />}
            {definition.data && object.data !== undefined && <InspectorProperties object={object.data} type={definition.data} />}
        </div>
    )
}
