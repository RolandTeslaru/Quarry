import { Ontology } from '@quarry/shared/domain'
import { getTypeRids } from '../filters'
import { getLinkName } from '../names'
import { ObjectFiltersContext } from '../sdk/context'
import { PropertyCondition } from './PropertyCondition'
import { PropertyConditions, ReferencedByLabel } from './ReferencedByLabel'
import { TypeNames } from './TypeNames'

import Filter   = Ontology.Query.Filter
import LinkType = Ontology.LinkType
import Scope    = Ontology.Query.Scope

// The first link's, and every other's: any of them will do.
const PREFIXES = ['via', 'or']

interface Props {
    filter: Filter.LinkedTo
}



export function LinkedToLabel({ filter }: Props) {

    const { links = [], targetScope } = filter

    const [, [{ data: linkTypes = {} }]] = ObjectFiltersContext.useWith(
        () => null,
        query => [query.linkType.getMany(links.map(link => link.linkTypeRid))],
    )

    return (
        <>
            <ScopeLabel scope={targetScope} />

            {!links.length && <span className='block font-normal'>via any relationship</span>}

            {links.map((link, index) => (
                <LinkLabel
                    key={link.linkTypeRid}
                    prefix={PREFIXES[Math.min(index, 1)]}
                    link={link}
                    linkType={linkTypes[link.linkTypeRid]}
                />
            ))}
        </>
    )
}



interface LinkLabelProps {
    prefix:   string
    link:     Filter.LinkedTo.Link
    linkType: LinkType | undefined
}



// A link the filter follows, and what the object that stores it must match.
function LinkLabel({ prefix, link, linkType }: LinkLabelProps) {
    return (
        <span className='block'>
            <span className='font-normal'>{prefix} {getLinkName(linkType, link.direction)}</span>{' '}
            {link.backingScope && <PropertyConditions filters={link.backingScope.filters} />}
        </span>
    )
}



interface ScopeLabelProps {
    scope: Scope
}



// The objects at the other end: "Company or Person matching “Air”".
function ScopeLabel({ scope }: ScopeLabelProps) {

    const { text, filters } = scope

    const rids = getTypeRids(filters)

    return (
        <>
            {!rids.length && 'any object'}
            {rids.length > 0 && <TypeNames rids={rids} />}
            {text && <> matching “{text}”</>}
            {filters.map((filter, index) => (
                <ScopeFilter key={index} filter={filter} />
            ))}
        </>
    )
}



interface ScopeFilterProps {
    filter: Filter
}



function ScopeFilter({ filter }: ScopeFilterProps) {
    switch (filter.type) {
        // Already named by the scope itself.
        case 'objectType':
            return null

        case 'property':
            return <PropertyCondition filter={filter} />

        case 'referencedBy':
            return <ReferencedByLabel filter={filter} />

        case 'linkedTo':
            return (
                <span className='block pl-2'>
                    Linked to <LinkedToLabel filter={filter} />
                </span>
            )
    }
}
