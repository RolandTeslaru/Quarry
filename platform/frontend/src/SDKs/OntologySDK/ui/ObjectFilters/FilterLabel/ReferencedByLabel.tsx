import { Ontology } from '@quarry/shared/domain'
import { PropertyCondition } from './PropertyCondition'
import { TypeNames } from './TypeNames'

import Filter = Ontology.Query.Filter

interface Props {
    filter: Filter.ReferencedBy
}



export function ReferencedByLabel({ filter }: Props) {
    return (
        <>
            <TypeNames rids={[filter.objectTypeRid]} />{' '}
            <PropertyConditions filters={filter.filters} />
        </>
    )
}



interface ConditionsProps {
    filters: Filter[]
}



// What an object on the way must match: the one that stores a link, or that leads here.
export function PropertyConditions({ filters }: ConditionsProps) {
    return (
        <>
            <span className='font-normal'>where</span>
            {filters.map((filter, index) => filter.type === 'property' && (
                <PropertyCondition key={index} filter={filter} />
            ))}
        </>
    )
}
