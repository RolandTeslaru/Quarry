import { Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { api } from '@/SDKs/api'
import type { OntologySDKImpl } from '../sdk'

import Quicksearch = Ontology.Quicksearch

export class QueryActions extends ActionGroup<OntologySDKImpl> {

    protected readonly log = log.withContext('Ontology.Actions.Query')



    public quickSearch(request: Quicksearch.Request): Promise<Quicksearch.Response> {
        return Ontology.API.Query.quickSearch(api, request)
    }



    public getFilterCounts(
        request: Quicksearch.FilterCounts.Request,
    ): Promise<Quicksearch.FilterCounts.Response> {
        return Ontology.API.Query.getFilterCounts(api, request)
    }



    public getFilterValues(
        request: Quicksearch.FilterValues.Request,
    ): Promise<Quicksearch.FilterValues.Response> {
        return Ontology.API.Query.getFilterValues(api, request)
    }



    public sql(request: Ontology.Query.Request): Promise<Ontology.Query.Response> {
        return Ontology.API.Query.query(api, request)
    }
}
