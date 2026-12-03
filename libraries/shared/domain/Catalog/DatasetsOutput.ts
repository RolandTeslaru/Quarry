import { z } from "zod"
import { Stdio } from "../Stdio/Stdio"

/**
 * How a process writes a job's dataset outputs over its stdio (DatasetsOutputMiddleware): it asks for a write URL for
 * each file it completes, PUTs the file straight to storage, then says it's uploaded, by output parameter. The files
 * join the outputs' transactions, committed if it exits 0.
 */
export namespace DatasetsOutput {

    export namespace WriteUrl {

        export const Request = Stdio.Request.Base.extend({
            pattern: z.literal("write-url"),
            output:  z.string(),                                // the output's parameter
            file:    z.string(),                                // part-0.parquet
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
        file:   z.string(),
        bytes:  z.number().int().nonnegative(),
    })
    export type  FileUploaded = z.infer<typeof FileUploaded>
}
