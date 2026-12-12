import { z } from "zod"
import { Foundations } from "../Foundations"
import { Resource } from "../Library/Resource"

export namespace Exploration {

    export type  Rid = Foundations.Rid<"object-explorer", "object-exploration">
    export const Rid = Foundations.Rid.generateSchema("object-explorer", "object-exploration")
    export const createRid = () => Foundations.Rid.create("object-explorer", "object-exploration")

    export const Schema = Resource.Base.extend({
        rid:       Rid,
        type:      z.literal("object-exploration"),
        parentRid: Resource.Rid,
    })
}
export type Exploration = z.infer<typeof Exploration.Schema>
