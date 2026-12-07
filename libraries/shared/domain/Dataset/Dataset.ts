import { z } from "zod"
import { Storage } from "../Storage"
import { Foundations } from "../Foundations"
import { Resource } from "../Library/Resource"
import { Transaction } from "../Catalog/Transaction"

/** A versioned table: immutable files + transactions + schema. The library fields plus the catalog's own. */
export namespace Dataset {

    export type  Rid = Foundations.Rid<"catalog", "dataset">
    export const Rid = Foundations.Rid.generateSchema("catalog", "dataset")
    export const createRid = () => Foundations.Rid.create("catalog", "dataset")

    // A version's number on its branch: its transaction's sequence. Lazy, as Transaction's own schema reads Dataset's
    // when it loads: the two modules import each other.
    export const Sequence = z.lazy(() => Transaction.Sequence)
    export type  Sequence = Transaction.Sequence

    export const Schema = Resource.Base.extend({
        rid:           Rid,
        type:          z.literal("dataset"),
        parentRid:     Resource.Rid,
        lastSequence:  Sequence,                    // on branch main
    })

    /** The bucket folder holding every file the dataset ever had, each transaction's in a folder of its own. */
    export const getStorageRoot = (rid: Rid): string => `${rid}/`

    /** The bucket folder for one transaction's files. A new folder per transaction: keys are never reused. */
    export const getStoragePrefix = (rid: Rid, transactionRid: Transaction.Rid): string => `${getStorageRoot(rid)}${transactionRid}/`

    /** The bucket key of one of a transaction's files. */
    export const getStorageKey = (rid: Rid, transactionRid: Transaction.Rid, filename: string): Storage.File.Key =>
        Storage.File.Key.parse(`${getStoragePrefix(rid, transactionRid)}${filename}`)
}
export type Dataset = z.infer<typeof Dataset.Schema>
