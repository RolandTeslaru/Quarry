import { z } from "zod"
import { Storage } from "../Storage"
import { Foundations } from "../Foundations"
import { Dataset } from "../Dataset/Dataset"
import { TabularSchema } from "./TabularSchema"

/**
 * A dataset at one sequence on one branch: latest snapshot + later
 * transactions, applied in order. Computed on request, never stored — so
 * it has no identity of its own.
 */
export namespace Version {

    /** A stored file, plus its name within this dataset. */
    export const File = Storage.File.Schema.and(z.object({ logicalPath: z.string().min(1) }))
    export type  File = z.infer<typeof File>

    export const Schema = z.object({
        branch:   Foundations.Branch,
        sequence: Dataset.Sequence,
        schema:   TabularSchema.Schema.nullable(),
        files:    File.array(),
        rowCount: z.number().int().nullable(),
    })
}
export type Version = z.infer<typeof Version.Schema>
