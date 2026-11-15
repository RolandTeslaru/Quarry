import { z } from "zod"
import { Foundations } from "../Foundations"
import { MicroserviceCall } from "../Foundations/MicroserviceCall"
import { Job } from "../Forge/Job"
import { ObjectType } from "./ObjectType"

// What the Ontology service serves other services. An index job's runtime builds its version itself, through
// Ontology.API.Runtime.
export namespace Microservice {

    /** Each object type's live index version, and the job that built it — null if it was never indexed on the branch. */
    export namespace GetLiveIndexVersions {
        export const PATTERN = "ontology.get-live-index-versions"

        export const Request = z.object({
            objectTypeRids: ObjectType.Rid.array(),
            branch:         Foundations.Branch,
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.record(ObjectType.Rid, z.object({ version: z.number().int().positive(), jobRid: Job.Rid }).nullable())
        export type  Response = z.infer<typeof Response>
    }

    export const Calls = {
        getLiveIndexVersions: GetLiveIndexVersions,
    } satisfies MicroserviceCall.Calls
}
