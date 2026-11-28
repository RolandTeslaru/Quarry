import { z } from "zod"
import type { AxiosInstance } from "axios"
import { ObjectType } from "../../Ontology/ObjectType"
import { Pipeline } from "../Pipeline"


// An object type's indexation, at /api/ontology/object-types/:rid/indexation: started on request, as a published merge
// recipe (and later the 6-hour schedule) starts it. Starting needs write on the object type, reading it read. Mirrors
// Holocron's http controller.
export namespace Indexation {

    /** Its pipeline as it is now: whether a run is going, and how the last one went. Null before it has one. */
    export namespace Get {
        export const Response = z.object({ pipeline: Pipeline.Schema.nullable() })
        export type  Response = z.infer<typeof Response>
    }

    export async function get(api: AxiosInstance, objectTypeRid: ObjectType.Rid): Promise<Get.Response> {
        const { data } = await api.get(`/api/ontology/object-types/${objectTypeRid}/indexation`)
        return Get.Response.parse(data)
    }

    // Its queued edits into its edits dataset, then its pipeline's build started. Returns once Forge has the build,
    // before its jobs run: the pipeline's status says how it goes.
    export async function start(api: AxiosInstance, objectTypeRid: ObjectType.Rid): Promise<void> {
        await api.post(`/api/ontology/object-types/${objectTypeRid}/indexation`)
    }
}
