import { Ontology } from '@quarry/shared/domain'
import { ActionGroup, log } from '@quarry/standard-ui/SDKs/core'
import { api } from '@/SDKs/api'
import type { OntologySDKImpl } from '../sdk'

import API         = Ontology.API.Object
import OObject     = Ontology.Object
import Quicksearch = Ontology.Query.Quicksearch
import SQL         = Ontology.Query.SQL

export class ObjectActions extends ActionGroup<OntologySDKImpl> {

    protected readonly log = log.withContext('Ontology.Actions.Object')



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



    public runSql(request: SQL.Request): Promise<SQL.Response> {
        return API.runSql(api, request)
    }



    // Null if it's gone, or the user can't read it.
    public async get(rid: OObject.Rid): Promise<OObject | null> {

        const { object } = await API.get(api, { rid })

        return object
    }



    public readonly meta = {

        getMany: async (rids: OObject.Rid[]): Promise<OObject.Meta[]> => {

            const { objects } = await API.Meta.getMany(api, { rids })

            return objects
        },
    }



    public async group(request: API.Group.Request): Promise<API.Group.Response['groups']> {

        const { groups } = await API.group(api, request)

        return groups
    }
}
