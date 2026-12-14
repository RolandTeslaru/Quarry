import { z } from "zod"
import { Transaction } from "../Catalog/Transaction"
import { Foundations } from "../Foundations"
import { Storage } from "../Storage"
import { Mediaset } from "./Mediaset"



export namespace Item {

    export type  Rid = Foundations.Rid<"mediasets", "item">
    export const Rid = Foundations.Rid.generateSchema("mediasets", "item")
    export const createRid = () => Foundations.Rid.create("mediasets", "item")

    export const Metadata = z.object({
        mimeType: z.string().min(1),
    })
    export type Metadata = z.infer<typeof Metadata>

    export const Schema = z.object({
        rid:            Rid,
        mediasetRid:    Mediaset.Rid,
        transactionRid: Transaction.Rid,
        logicalPath:    Transaction.FileChange.LogicalPath,
        format:         Storage.File.Format,
        bytes:          Storage.File.Schema.shape.bytes,
        metadata:       Metadata,
        sequence:       Transaction.Sequence,
        branch:         Foundations.Branch,
    })
}
export type Item = z.infer<typeof Item.Schema>
