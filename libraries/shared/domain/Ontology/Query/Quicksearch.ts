import { z } from "zod"
import { Foundations } from "../../Foundations"
import { Object as OObject } from "../Object"
import { ObjectType } from "../ObjectType"
import { Property } from "../Property"
import { Scope } from "./Scope"
import { Sort } from "./Sort"

import Pagination = Foundations.Pagination

const Count = z.number().int().nonnegative()

export namespace Quicksearch {

    export const Request = Scope.extend({
        sort: Sort.optional(),
        page: Pagination.Offset.generateSchema().prefault({}),
    })
    export type Request = z.infer<typeof Request>

    export const Response = z.object({
        items:          OObject.Meta.Schema.array(),
        objectTypeRids: ObjectType.Rid.array(),
        nextOffset:     Pagination.Offset.Next,
    })
    export type Response = z.infer<typeof Response>



    export namespace FilterCounts {

        export const Request = Scope
        export type Request = Scope

        export const Response = z.object({
            steps: z.array(z.object({
                before: Count,
                after:  Count,
            })),
            total: Count,       // after every filter, or all of them without any
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace FilterValues {

        export const Request = Scope.extend({
            property: Property.ApiName,
            search:   z.string().trim().default(""),
            page:     Pagination.Offset.generateSchema().prefault({}),
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            items:      Property.Value.unwrap().array(),
            nextOffset: Pagination.Offset.Next,
        })
        export type Response = z.infer<typeof Response>
    }
}
