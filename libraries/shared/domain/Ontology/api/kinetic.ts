import { z } from "zod"
import type { AxiosInstance } from "axios"
import { ActionType } from "../ActionType"
import { Edit } from "../Edit"
import { Property } from "../Property"


// Running action types, at /api/ontology/action-types/:rid/execute. Mirrors Ontology's KineticController.
export namespace Kinetic {

    // One run of the action type with the form's values: its edits, stored in Holocron's edit queue, not yet applied
    // to an index. Needs read on the action type and on its object type.
    export namespace ExecuteAction {

        // The form's values, by parameter. An object parameter's value is the picked object's primary key. A
        // parameter left out leaves the properties it maps untouched; one given as null empties them.
        export const Request = z.object({
            parameters: z.record(ActionType.Parameter.ApiName, Property.Value).default({}),
        })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({
            edits: Edit.Schema.array(),
        })
        export type  Response = z.infer<typeof Response>
    }



    export async function executeAction(api: AxiosInstance, actionTypeRid: ActionType.Rid, req: z.input<typeof ExecuteAction.Request>): Promise<ExecuteAction.Response> {
        const { data } = await api.post(`/api/ontology/action-types/${actionTypeRid}/execute`, req)
        return ExecuteAction.Response.parse(data)
    }
}
