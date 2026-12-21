import { z } from "zod"
import { Property } from "./Property"
import { Count, Page } from "./pagination"

export namespace Query {

    export const Request = z.strictObject({
        sql:  z.string().trim().min(1).max(32_768),
        page: Page,
    })
    export type Request = z.infer<typeof Request>

    export const Response = z.object({
        columns:    z.array(z.object({
            name: z.string(),
            type: z.string(),
        })),
        rows:       Property.Value.array().array(),
        nextOffset: Count.nullable(),
    })
    export type Response = z.infer<typeof Response>
}
