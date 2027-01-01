import type { Ontology } from '@quarry/shared/domain'
import { describeCondition, getPropertyName } from '../names'
import { ObjectFiltersContext } from '../sdk/context'

interface Props {
    filter: Ontology.Query.Filter.Property
}



// "Status is Active", whichever object type the property is on.
export function PropertyCondition({ filter }: Props) {
    return (
        <span className='block'>
            <PropertyName filter={filter} /> {describeCondition(filter)}
        </span>
    )
}



export function PropertyName({ filter }: Props) {

    const [, [{ data: objectType }]] = ObjectFiltersContext.useWith(
        () => null,
        query => [query.objectType.get(filter.objectTypeRid)],
    )

    return getPropertyName(objectType, filter.property)
}
