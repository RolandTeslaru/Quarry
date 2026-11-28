import { z } from "zod"
import type { AxiosInstance } from "axios"
import { ObjectType } from "../../Ontology/ObjectType"
import { Generation as GenerationD } from "../Generation"


// An object type's generations, at /api/ontology/object-types/:rid/generations: a generation job's runtime only, with
// the job's scoped token. It builds its object type's next generation. Mirrors Holocron's runtime-http controller.
//
// Opening hands out a lease: commit and abort must bring it back. A generation another open has replaced since (its
// job given up on) is no longer this lease's, so a late commit or abort from it changes nothing (docs/design/holocron.md §5).
export namespace Generation {

    // The next generation's empty table, and a login that may only INSERT into it.
    export namespace Open {

        // Where the job's container reaches the index server, as whom, the one table it loads, and its lease.
        export const Response = z.object({
            lease:    GenerationD.Lease,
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
            lease:  GenerationD.Lease,
            source: GenerationD.Source,
        })
        export type  Request = z.infer<typeof Request>
    }

    // The open generation dropped, and its login: the runtime's own, given up on.
    export namespace Abort {

        export const Request = z.object({ lease: GenerationD.Lease })
        export type  Request = z.infer<typeof Request>
    }



    export async function open(api: AxiosInstance, objectTypeRid: ObjectType.Rid): Promise<Open.Response> {
        const { data } = await api.post(`/api/ontology/object-types/${objectTypeRid}/generations/open`)
        return Open.Response.parse(data)
    }

    export async function commit(api: AxiosInstance, objectTypeRid: ObjectType.Rid, req: Commit.Request): Promise<void> {
        await api.post(`/api/ontology/object-types/${objectTypeRid}/generations/commit`, req)
    }

    export async function abort(api: AxiosInstance, objectTypeRid: ObjectType.Rid, req: Abort.Request): Promise<void> {
        await api.post(`/api/ontology/object-types/${objectTypeRid}/generations/abort`, req)
    }
}
