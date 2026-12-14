import { z } from "zod"
import { Storage } from "../Storage"
import { Foundations } from "../Foundations"
import { Transaction } from "./Transaction"

/**
 * A resource at one sequence on one branch: latest snapshot + later
 * transactions, applied in order. Computed on request, never stored — so
 * it has no identity of its own.
 */
export namespace Version {

    /** A stored file, plus its name within this resource. */
    export const File = Storage.File.Schema.extend({
        transactionRid: Transaction.Rid,
        logicalPath:    Transaction.FileChange.LogicalPath,
    })
    export type  File = z.infer<typeof File>

    export const Schema = z.object({
        branch:   Foundations.Branch,
        sequence: Transaction.Sequence,
        files:    File.array(),
    })
}
export type Version = z.infer<typeof Version.Schema>
