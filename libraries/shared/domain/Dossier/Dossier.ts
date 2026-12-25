import { z } from "zod"
import { Foundations } from "../Foundations"
import { Resource } from "../Library/Resource"
import { Document } from "./Document"

export namespace Dossier {

    export type  Rid = Foundations.Rid<"dossier", "dossier">
    export const Rid = Foundations.Rid.generateSchema("dossier", "dossier")
    export const createRid = () => Foundations.Rid.create("dossier", "dossier")

    export const Schema = Resource.Base.extend({
        rid:       Rid,
        type:      z.literal("dossier"),
        parentRid: Resource.Rid,
        content:   Document.Schema,
        revision:  z.number().int().positive(),        // one more with every save
    })

    export namespace Meta {
        export const Schema = Dossier.Schema.omit({
            content:  true,
            revision: true,
        })
    }
    export type Meta = z.infer<typeof Meta.Schema>
}
export type Dossier = z.infer<typeof Dossier.Schema>
