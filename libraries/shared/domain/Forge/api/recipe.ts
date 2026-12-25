import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Dataset } from "../../Dataset/Dataset"
import { Branch, MAIN_BRANCH } from "../../Foundations/Branch"
import { Lineage } from "../../Library/Lineage"
import { Recipe as RecipeD } from "../Recipe"

/** What computes a dataset, and whether the dataset is up to date with it. */
export namespace Recipe {

    /** What computes this dataset on this branch — null if nothing does. */
    export namespace GetCurrent {
        export const Query = z.object({
            datasetRid: Dataset.Rid,
            branch:     Branch.default(MAIN_BRANCH),
        })
        export type  Query = z.infer<typeof Query>

        export const Response = z.object({ recipe: RecipeD.Schema.nullable() })
        export type  Response = z.infer<typeof Response>
    }

    /** Whether these datasets are what their recipes would compute now, and how far up each one's nearest stale dataset is. */
    export namespace GetStaleness {
        export const Request = z.object({
            datasetRids: Dataset.Rid.array().min(1),
            branch:      Branch.default(MAIN_BRANCH),
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({ staleness: z.record(Dataset.Rid, Lineage.Staleness.Schema) })
        export type  Response = z.infer<typeof Response>
    }

    export async function getCurrent(api: AxiosInstance, query: z.input<typeof GetCurrent.Query>): Promise<GetCurrent.Response> {
        const { data } = await api.get("/api/forge/recipes/current", { params: query })
        return GetCurrent.Response.parse(data)
    }

    export async function getStaleness(api: AxiosInstance, req: z.input<typeof GetStaleness.Request>): Promise<GetStaleness.Response> {
        const { data } = await api.post("/api/forge/staleness", req)
        return GetStaleness.Response.parse(data)
    }
}
