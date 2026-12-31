import { z } from "zod"
import type { AxiosInstance } from "axios"
import { LinkType as LinkTypeD } from "../LinkType"
import { ObjectType as ObjectTypeD } from "../ObjectType"
import { View } from "../View"
import * as ObjectTypeMod from "./object-type"
import * as LinkTypeMod   from "./link-type"
import * as ActionTypeMod from "./action-type"
import * as ObjectMod     from "./object"
import * as WayfinderMod  from "./wayfinder"

/** Ontology's HTTP API, at /api/ontology. */
export namespace API {
    export import ObjectType = ObjectTypeMod.ObjectType
    export import LinkType   = LinkTypeMod.LinkType
    export import ActionType = ActionTypeMod.ActionType
    export import Object     = ObjectMod.Object
    export import Wayfinder  = WayfinderMod.Wayfinder



    export namespace GetView {

        export const Request = z.strictObject({
            objectTypeRids: ObjectTypeD.Rid.array(),
            linkTypeRids:   LinkTypeD.Rid.array(),
        })
        export type Request = z.infer<typeof Request>

        export const Response = View.Schema
        export type  Response = View
    }



    export async function getView(api: AxiosInstance, request: GetView.Request): Promise<GetView.Response> {

        const { data } = await api.post("/api/ontology/view", request)

        return GetView.Response.parse(data)
    }
}
