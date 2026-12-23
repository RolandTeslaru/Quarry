import { Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { api } from '@/SDKs/api'
import type { OntologySDKImpl } from '../sdk'

import API       = Ontology.API.Wayfinder
import Wayfinder = Ontology.Wayfinder

export class WayfinderActions extends ActionGroup<OntologySDKImpl> {

    protected readonly log = log.withContext('Ontology.Actions.Wayfinder')



    public getRelationships(): Promise<Wayfinder.Relationships> {
        return API.getRelationships(api)
    }



    public hydrateGraph(request: API.HydrateGraph.Request): Promise<Wayfinder.Graph> {
        return API.hydrateGraph(api, request)
    }



    public getObjects(request: API.GetObjects.Request): Promise<API.GetObjects.Response> {
        return API.getObjects(api, request)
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



function getRelationships(starts: Ontology.Object.Reference[], data: Wayfinder.Neighbors) {

    const selected = new Set(starts.map(Wayfinder.key))

    return data.directions
        .map(direction => {
            const other = Ontology.LinkType.getOtherSide(direction.side)
            const links = data.links.filter(link =>
                link.linkTypeRid === direction.linkTypeRid &&
                link.fromVia === (direction.origin ? direction.side : undefined) &&
                selected.has(Wayfinder.key(link[direction.side])),
            )
            const matches = new Set(links.map(link => Wayfinder.key(link[other])))

            return {
                direction,
                links,
                target: data.types[direction.target],
                count:  matches.size,
            }
        })
}
