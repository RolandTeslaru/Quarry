import { z } from "zod"
import { Foundations } from "../Foundations"
import { Resource } from "../Library/Resource"
import { Transaction } from "../Catalog/Transaction"

/** A versioned table: immutable files + transactions + schema. The resource retains its original catalog RID. */
export namespace Dataset {

    export type  Rid = Foundations.Rid<"catalog", "dataset">
    export const Rid = Foundations.Rid.generateSchema("catalog", "dataset")
    export const createRid = () => Foundations.Rid.create("catalog", "dataset")

    export const Sequence = Transaction.Sequence
    export type  Sequence = Transaction.Sequence

    export const Schema = Resource.Base.extend({
        rid:           Rid,
        type:          z.literal("dataset"),
        parentRid:     Resource.Rid,
        lastSequence:  Sequence,                    // on branch main
    })
}
export type Dataset = z.infer<typeof Dataset.Schema>
