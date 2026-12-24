import { Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { api } from '@/SDKs/api'
import type { OntologySDKImpl } from '../sdk'

import API       = Ontology.API.Wayfinder
import Wayfinder = Ontology.Wayfinder
import OObject   = Ontology.Object

export class WayfinderActions extends ActionGroup<OntologySDKImpl> {

    protected readonly log = log.withContext('Ontology.Actions.Wayfinder')



    public getRelationships(): Promise<Wayfinder.Relationships> {
        return API.getRelationships(api)
    }



    public hydrateGraph(request: API.HydrateGraph.Request): Promise<Wayfinder.Graph> {
        return API.hydrateGraph(api, request)
    }



    public async getNeighbors(request: API.GetNeighbors.Request): Promise<Neighbors> {

        const data = await API.getNeighbors(api, request)

        return {
            ...data,
            relationships: getRelationships(request.starts, data),
        }
    }



    public getLinks(request: API.GetLinks.Request): Promise<Wayfinder.Traversal> {
        return API.getLinks(api, request)
    }



    public getSharedNeighbors(request: API.GetSharedNeighbors.Request): Promise<Wayfinder.Traversal> {
        return API.getSharedNeighbors(api, request)
    }



    public getShortestPaths(request: API.GetShortestPaths.Request): Promise<Wayfinder.Traversal> {
        return API.getShortestPaths(api, request)
    }



    public getPaths(request: API.GetPaths.Request): Promise<Wayfinder.Traversal> {
        return API.getPaths(api, request)
    }
}

type Neighbors = Wayfinder.Neighbors & {
    relationships: ReturnType<typeof getRelationships>
}



function getRelationships(starts: OObject.Rid[], data: Wayfinder.Neighbors) {

    const selected = new Set(starts)

    return data.hops
        .map(hop => {
            const other = Ontology.LinkType.getOtherSide(hop.side)
            const links = data.links.filter(link =>
                link.linkTypeRid === hop.linkTypeRid &&
                link.intermediary?.side === (hop.origin ? hop.side : undefined) &&
                selected.has(link[hop.side]),
            )
            const matches = new Set(links.map(link => link[other]))

            return {
                hop,
                links,
                target: data.types[hop.target],
                count:  matches.size,
            }
        })
}
