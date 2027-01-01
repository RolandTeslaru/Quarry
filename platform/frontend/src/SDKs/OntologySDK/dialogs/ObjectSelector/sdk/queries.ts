import { Ontology } from '@quarry/shared/domain'
import { OntologySDK } from '@/SDKs/OntologySDK/sdk'

import OObject     = Ontology.Object
import ObjectType  = Ontology.ObjectType
import Quicksearch = Ontology.Query.Quicksearch

interface ObjectPage extends Quicksearch.Response {
    types: Record<ObjectType.Rid, ObjectType.Meta>      // of the items
}

export type ObjectSelectorQueries = typeof queries

// Named after the API, as OntologySDK's are.
export const queries = {

    object: {
        // With the objects' types, so a row never shows up before its icon.
        quickSearch: (request: Quicksearch.Request) => {

            const search = OntologySDK.query.object.quickSearch(request)

            return {
                ...search,
                queryKey: [...search.queryKey, 'types'] as const,
                queryFn:  async (): Promise<ObjectPage> => {
                    const page  = await OntologySDK.fetch(search)
                    const types = await OntologySDK.fetch(queries.objectType.meta.getMany(getObjectTypeRids(page.items)))

                    return {
                        ...page,
                        types,
                    }
                },
            }
        },
    },

    objectType: {
        meta: {
            getMany: (rids: ObjectType.Rid[]) => ({
                ...OntologySDK.query.objectType.meta.getMany(rids),
                enabled: rids.length > 0,
            }),
        },
    },
}



export function getObjectTypeRids(objects: Iterable<OObject.Meta>): ObjectType.Rid[] {

    const rids = new Set<ObjectType.Rid>()

    for (const { rid } of objects)
        rids.add(OObject.getTypeRid(rid))

    return [...rids]
}
