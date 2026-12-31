import { z } from "zod"
import { Foundations } from "../../Foundations"
import { Property } from "../Property"

import Pagination = Foundations.Pagination

export namespace SQL {

    export const Request = z.strictObject({
        sql:  z.string().trim().min(1).max(32_768),
        page: Pagination.Offset.generateSchema().prefault({}),
    })
    export type Request = z.infer<typeof Request>

    export const Response = z.object({
        columns:    z.array(z.object({
            name: z.string(),
            type: z.string(),
        })),
        rows:       Property.Value.array().array(),
        nextOffset: Pagination.Offset.Next,
    })
    export type Response = z.infer<typeof Response>
}
