import { z } from "zod"
import { Foundations } from "../Foundations"
import { Object as OObject } from "./Object"
import { ObjectType } from "./ObjectType"
import { Query } from "./Query"

export namespace Group {

    // Saved constellations use this RID prefix for their groups.
    export type  Rid = Foundations.Rid<"constellation", "group">
    export const Rid = Foundations.Rid.generateSchema("constellation", "group")
    export const createRid = () => Foundations.Rid.create("constellation", "group")

    export const Static = z.object({
        type:       z.literal("static"),
        objectRids: OObject.Rid.array(),
    })
    export type Static = z.infer<typeof Static>

    export const Dynamic = z.object({
        type:  z.literal("dynamic"),
        query: Query.Scope,
    })
    export type Dynamic = z.infer<typeof Dynamic>

    export const Membership = z.discriminatedUnion("type", [Static, Dynamic])
    export type Membership = z.infer<typeof Membership>

    export const Schema = z.object({
        rid:           Rid,
        objectTypeRid: ObjectType.Rid,
        membership:    Membership,
    })
}
export type Group = z.infer<typeof Group.Schema>
