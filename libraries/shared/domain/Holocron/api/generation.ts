import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Dataset } from "../../Dataset/Dataset"
import { ObjectType } from "../../Ontology/ObjectType"


// An object type's generations, at /api/ontology/object-types/:rid/generations: a generation job's runtime only, with
// the job's scoped token. It builds its object type's next generation. Mirrors Holocron's runtime-http controller.
export namespace Generation {

    // The next generation's empty table, and a login that may only INSERT into it.
    export namespace Open {

        // Where the job's container reaches the index server, as whom, and the one table it loads.
        export const Response = z.object({
            host:     z.string(),
            port:     z.number().int().positive(),
            database: z.string(),
            user:     z.string(),
            password: z.string(),
            schema:   z.string(),
            table:    z.string(),
        })
        export type  Response = z.infer<typeof Response>
    }

    // The open generation goes live: loaded from its one source dataset, at the version Forge pinned for the job.
    export namespace Commit {

        export const Request = z.object({
            source: z.object({
                datasetRid: Dataset.Rid,
                sequence:   Dataset.Sequence,
            }),
        })
        export type  Request = z.infer<typeof Request>
    }



    export async function open(api: AxiosInstance, objectTypeRid: ObjectType.Rid): Promise<Open.Response> {
        const { data } = await api.post(`/api/ontology/object-types/${objectTypeRid}/generations/open`)
        return Open.Response.parse(data)
    }

    export async function commit(api: AxiosInstance, objectTypeRid: ObjectType.Rid, req: Commit.Request): Promise<void> {
        await api.post(`/api/ontology/object-types/${objectTypeRid}/generations/commit`, req)
    }

    // The open generation dropped, and its login. Safe to repeat.
    export async function abort(api: AxiosInstance, objectTypeRid: ObjectType.Rid): Promise<void> {
        await api.post(`/api/ontology/object-types/${objectTypeRid}/generations/abort`)
    }
}
