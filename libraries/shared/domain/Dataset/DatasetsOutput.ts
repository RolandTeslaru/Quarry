import { z } from "zod"
import { Stdio } from "../Stdio/Stdio"
import { TabularSchema } from "./TabularSchema"

/**
 * How a process writes a job's dataset outputs over its stdio (DatasetsOutputMiddleware): it asks for a write URL for
 * each file it completes, PUTs the file straight to storage, then says it's uploaded, by output parameter. The files
 * join the outputs' transactions, committed if it exits 0.
 */
export namespace DatasetsOutput {

    // A file of an output: a plain name, in a format Catalog reads. Parquet from write_table (part-0.parquet), or a
    // raw file from write_file (orders-2026-12.csv).
    export const File = z.string()
        .regex(/^[A-Za-z0-9._-]+$/, "a plain file name, like part-0.parquet")
        .refine((name) => TabularSchema.Reader.formatOf(name) !== null, "a .parquet, .csv or .json (.jsonl, .ndjson) file")

    export namespace WriteUrl {

        export const Request = Stdio.Request.Base.extend({
            pattern: z.literal("write-url"),
            output:  z.string(),                                // the output's parameter
            file:    File,
        })
        export type  Request = z.infer<typeof Request>

        /** Where to PUT that one file. */
        export const Response = Stdio.Response.Base.extend({
            url: z.string(),
        })
        export type  Response = z.infer<typeof Response>
    }

    /** The file is in storage: it joins the output's next version. */
    export const FileUploaded = Stdio.Event.Base.extend({
        event:  z.literal("file-uploaded"),
        output: z.string(),
        file:   File,
        bytes:  z.number().int().nonnegative(),
    })
    export type  FileUploaded = z.infer<typeof FileUploaded>
}
