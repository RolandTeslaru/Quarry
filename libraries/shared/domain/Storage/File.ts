import { z } from "zod"

// The key identifies immutable bytes. The resource writing them owns their logical name.
export namespace File {

    export const Key = z.string().min(1).brand("Storage.File.Key")
    export type  Key = z.infer<typeof Key>

    export const Format = z.enum(["parquet", "csv", "json"])
    export type  Format = z.infer<typeof Format>

    export const Schema = z.object({
        key:    Key,
        bytes:  z.number().int().nonnegative(),
        format: Format,
    })

    /** The format a key's or a file name's extension says it is, or null if it's not one we know. */
    export const formatOf = (name: string): Format | null => {
        const lower = name.toLowerCase()

        if (lower.endsWith(".parquet")) return "parquet"
        if (lower.endsWith(".csv"))     return "csv"
        if (lower.endsWith(".json") || lower.endsWith(".jsonl") || lower.endsWith(".ndjson")) return "json"

        return null
    }
}
export type File = z.infer<typeof File.Schema>
