import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Dataset } from "../../Dataset/Dataset"
import { ObjectType } from "../ObjectType"


// An index job's runtime only, with the job's scoped token: it builds its object type's next index version.
// Mirrors Holocron's runtime-http controller.
export namespace Runtime {

    // ─── OpenIndexVersion ───────────────────────────────────────────────────
    // The next version's empty table, and a login that may only INSERT into it.
    export namespace OpenIndexVersion {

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



    // ─── CommitIndexVersion ─────────────────────────────────────────────────
    // The open version goes live, built from these input versions.
    export namespace CommitIndexVersion {

        export const Request = z.object({
            inputs: z.record(Dataset.Rid, Dataset.Sequence),
        })
        export type  Request = z.infer<typeof Request>
    }



    export async function openIndexVersion(api: AxiosInstance, objectTypeRid: ObjectType.Rid): Promise<OpenIndexVersion.Response> {
        const { data } = await api.post(`/api/ontology/object-types/${objectTypeRid}/index-versions/open`)
        return OpenIndexVersion.Response.parse(data)
    }

    export async function commitIndexVersion(api: AxiosInstance, objectTypeRid: ObjectType.Rid, req: CommitIndexVersion.Request): Promise<void> {
        await api.post(`/api/ontology/object-types/${objectTypeRid}/index-versions/commit`, req)
    }

    // The open version dropped, and its login. Safe to repeat.
    export async function abortIndexVersion(api: AxiosInstance, objectTypeRid: ObjectType.Rid): Promise<void> {
        await api.post(`/api/ontology/object-types/${objectTypeRid}/index-versions/abort`)
    }
}
