import { Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { api } from '@/SDKs/api'
import type { OntologySDKImpl } from '../sdk'

import API         = Ontology.API.Query
import OObject     = Ontology.Object
import Quicksearch = Ontology.Quicksearch

export class QueryActions extends ActionGroup<OntologySDKImpl> {

    protected readonly log = log.withContext('Ontology.Actions.Query')



    public quickSearch(request: Quicksearch.Request): Promise<Quicksearch.Response> {
        return API.quickSearch(api, request)
    }



    public getFilterCounts(
        request: Quicksearch.FilterCounts.Request,
    ): Promise<Quicksearch.FilterCounts.Response> {
        return API.getFilterCounts(api, request)
    }



    public getFilterValues(
        request: Quicksearch.FilterValues.Request,
    ): Promise<Quicksearch.FilterValues.Response> {
        return API.getFilterValues(api, request)
    }



    public sql(request: Ontology.Query.Request): Promise<Ontology.Query.Response> {
        return API.query(api, request)
    }



    // Null if it's gone, or the user can't read it.
    public async getObject(rid: OObject.Rid): Promise<OObject | null> {

        const { object } = await API.getObject(api, { rid })

        return object
    }



    public async getObjectMetas(rids: OObject.Rid[]): Promise<OObject.Meta[]> {

        const { objects } = await API.getObjectMetas(api, { rids })

        return objects
    }



    public async groupObjects(request: API.GroupObjects.Request): Promise<API.GroupObjects.Response['groups']> {

        const { groups } = await API.groupObjects(api, request)

        return groups
    }
}
