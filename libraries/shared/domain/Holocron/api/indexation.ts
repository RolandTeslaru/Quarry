import type { AxiosInstance } from "axios"
import { ObjectType } from "../../Ontology/ObjectType"


// An object type's indexation, at /api/ontology/object-types/:rid/indexation: started on request, as a published merge
// recipe (and later the 6-hour schedule) starts it. Needs write on the object type. Mirrors Holocron's http controller.
export namespace Indexation {

    // Its queued edits into its edits dataset, then its pipeline's build started. Returns once Forge has the build,
    // before its jobs run: the pipeline's status says how it goes.
    export async function start(api: AxiosInstance, objectTypeRid: ObjectType.Rid): Promise<void> {
        await api.post(`/api/ontology/object-types/${objectTypeRid}/indexation`)
    }
}
