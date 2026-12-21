import type { AxiosInstance } from "axios"
import type { z } from "zod"
import { Quicksearch } from "../Quicksearch"
import { Query as SQL } from "../Query"

export namespace Query {

    export async function quickSearch(
        api:     AxiosInstance,
        request: z.input<typeof Quicksearch.Request>,
    ): Promise<Quicksearch.Response> {

        const { data } = await api.post("/api/ontology/objects/quick-search", request)

        return Quicksearch.Response.parse(data)
    }



    export async function getFilterCounts(
        api:     AxiosInstance,
        request: Quicksearch.FilterCounts.Request,
    ): Promise<Quicksearch.FilterCounts.Response> {

        const { data } = await api.post("/api/ontology/objects/quick-search/filter-counts", request)

        return Quicksearch.FilterCounts.Response.parse(data)
    }



    export async function getFilterValues(
        api:     AxiosInstance,
        request: Quicksearch.FilterValues.Request,
    ): Promise<Quicksearch.FilterValues.Response> {

        const { data } = await api.post("/api/ontology/objects/quick-search/filter-values", request)

        return Quicksearch.FilterValues.Response.parse(data)
    }



    export async function query(
        api:     AxiosInstance,
        request: z.input<typeof SQL.Request>,
    ): Promise<SQL.Response> {

        const { data } = await api.post("/api/ontology/objects/query", request)

        return SQL.Response.parse(data)
    }
}
