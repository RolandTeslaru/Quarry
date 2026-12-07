import { z } from "zod"
import { Foundations } from "../Foundations"
import { User } from "../Identity/User"
import { Dataset } from "../Dataset/Dataset"
import { TabularSchema } from "./TabularSchema"
import { Transaction } from "./Transaction"

// How a dataset reads from one of its versions on: "from transaction n on, read it with this schema" (none: as raw
// files), until a later view on its branch replaces it. Applied by a person, or detected from the files a commit
// brought. Never changed: a new one replaces it.
export namespace View {

    export type  Rid = Foundations.Rid<"catalog", "view">
    export const Rid = Foundations.Rid.generateSchema("catalog", "view")
    export const createRid = () => Foundations.Rid.create("catalog", "view")

    export const Origin = z.enum(["applied", "detected"])
    export type  Origin = z.infer<typeof Origin>

    export const Schema = z.object({
        rid:            Rid,
        datasetRid:     Dataset.Rid,
        branch:         Foundations.Branch,
        transactionRid: Transaction.Rid,
        sequence:       Transaction.Sequence,                  // the version it holds from
        schema:         TabularSchema.Schema.nullable(),       // null: raw files
        origin:         Origin,
        setBy:          User.Rid.nullable(),                   // null: a service
        setAt:          z.coerce.date(),
    })
}
export type View = z.infer<typeof View.Schema>
