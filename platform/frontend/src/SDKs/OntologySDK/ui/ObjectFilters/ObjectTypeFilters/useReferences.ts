import { Ontology } from '@quarry/shared/domain'
import { ObjectFiltersContext } from '../sdk/context'
import { getObjects, getReferences } from './key-properties'

import LinkType = Ontology.LinkType
import OObject  = Ontology.Object
import Filter   = Ontology.Query.Filter



// Which properties hold an object's key, and the objects that are chosen for them.
export function useReferences(objectType: Ontology.ObjectType, filters: Filter[]) {

    // The Wayfinder has already read these.
    const [, [relationships]] = ObjectFiltersContext.useWith(
        () => null,
        query => [{
            ...query.wayfinder.getRelationships,
            refetchOnMount: false,
        }],
    )

    const { hops } = relationships.data ?? { hops: [] }

    const linkTypeRids = new Set<LinkType.Rid>()

    for (const hop of hops)
        if (hop.source === objectType.rid)
            linkTypeRids.add(hop.linkTypeRid)

    const [, [linkTypes]] = ObjectFiltersContext.useWith(
        () => null,
        query => [query.linkType.getMany([...linkTypeRids])],
    )

    const references = getReferences(objectType, linkTypes.data ?? {})
    const chosen     = filters.flatMap(filter => filter.type === 'property' ? getObjects(filter, references) : [])

    const [, [metas]] = ObjectFiltersContext.useWith(
        () => null,
        query => [query.object.meta.getMany(chosen)],
    )

    const objects: Record<OObject.Rid, OObject.Meta> = {}

    for (const item of metas.data ?? [])
        objects[item.rid] = item

    return {
        references,
        objects,
        loading:        relationships.isPending || linkTypes.isLoading,
        loadingObjects: metas.isLoading,
        error:          relationships.error ?? linkTypes.error ?? metas.error,
    }
}
