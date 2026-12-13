import { z } from "zod"

// The key identifies immutable bytes. The resource writing them owns their logical name.
export namespace File {

    export const Key = z.string().min(1).brand("Storage.File.Key")
    export type  Key = z.infer<typeof Key>

    export const Format = z.string().min(1)
    export type  Format = z.infer<typeof Format>

    export const Schema = z.object({
        key:    Key,
        bytes:  z.number().int().nonnegative(),
        format: Format,
    })

    export function formatOf(name: string): Format {

        const extension = name.match(/\.([^.\/]+)$/)?.[1].toLowerCase()

        if (extension === "jsonl" || extension === "ndjson")
            return "json"

        return extension ?? "bin"
    }
}
export type File = z.infer<typeof File.Schema>
