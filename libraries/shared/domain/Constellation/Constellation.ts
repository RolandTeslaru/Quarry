import { z } from "zod"
import { Foundations } from "../Foundations"
import { Resource } from "../Library/Resource"

export namespace Constellation {

    export type  Rid = Foundations.Rid<"constellation", "constellation">
    export const Rid = Foundations.Rid.generateSchema("constellation", "constellation")
    export const createRid = () => Foundations.Rid.create("constellation", "constellation")

    export const Schema = Resource.Base.extend({
        rid:       Rid,
        type:      z.literal("constellation"),
        parentRid: Resource.Rid,
    })
}
export type Constellation = z.infer<typeof Constellation.Schema>
