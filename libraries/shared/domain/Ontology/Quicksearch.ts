import { z } from "zod"
import { Foundations } from "../Foundations"
import { Object as OntologyObject } from "./Object"
import { ObjectType } from "./ObjectType"
import { Property } from "./Property"

import Pagination = Foundations.Pagination

const Count = z.number().int().nonnegative()

const Direction = z.enum(["asc", "desc"]).default("asc")

export namespace Quicksearch {

    const PropertyFilterBase = z.object({
        type:          z.literal("property"),
        objectTypeRid: ObjectType.Rid,
        property:      Property.ApiName,
    })

    export const PropertyFilter = z.union([
        PropertyFilterBase.extend({
            operator: z.literal("in"),
            values:   Property.Value.unwrap().array().min(1),
        }),
        PropertyFilterBase.extend({
            operator: z.literal("contains"),
            value:    z.string().min(1).max(512),
        }),
        PropertyFilterBase.extend({
            operator: z.literal("range"),
            from:     z.union([z.number(), z.string()]).optional(),
            to:       z.union([z.number(), z.string()]).optional(),
        }).refine(range => range.from !== undefined || range.to !== undefined, "A range needs a bound"),
        PropertyFilterBase.extend({
            operator: z.enum(["present", "missing"]),
        }),
    ])
    export type PropertyFilter = z.infer<typeof PropertyFilter>

    export const Filter = z.union([
        z.object({
            type: z.literal("objectType"),
            rids: ObjectType.Rid.array().min(1),
        }),
        PropertyFilter,

        // Objects that another type's matching objects point to with a foreign key.
        z.object({
            type:          z.literal("referencedBy"),
            objectTypeRid: ObjectType.Rid,
            property:      Property.ApiName,
            filters:       PropertyFilter.array().min(1),
        }),
    ])
    export type Filter = z.infer<typeof Filter>

    export const Sort = z.discriminatedUnion("by", [
        z.object({ by: z.literal("relevance") }),
        z.object({
            by:        z.enum(["title", "objectType"]),
            direction: Direction,
        }),
        z.object({
            by:        z.literal("property"),
            property:  Property.ApiName,
            direction: Direction,
        }),
    ])
    export type Sort = z.infer<typeof Sort>

    const Scope = z.strictObject({
        text:    z.string().trim().max(512).default(""),
        filters: Filter.array().max(32).default([]),
    })

    export const Request = Scope.extend({
        sort:    Sort.optional(),
        page:    Pagination.Offset.generateSchema().prefault({}),
        facet:   z.object({
            property: Property.ApiName,
            position: z.number().int().nonnegative(),
            interval: z.union([z.number().positive(), z.enum(["day", "month", "year"])]).optional(),
        }).optional(),
    })
    export type Request = z.infer<typeof Request>

    export const Response = z.object({
        items:          OntologyObject.Meta.Schema.array(),
        objectTypeRids: ObjectType.Rid.array(),
        nextOffset:     Pagination.Offset.Next,
        facet:          z.array(z.object({
            value: Property.Value,
            count: Count,
        })).optional(),
    })
    export type Response = z.infer<typeof Response>



    export namespace FilterCounts {

        export const Request = Scope
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            steps: z.array(z.object({
                before: Count,
                after:  Count,
            })),
        })
        export type Response = z.infer<typeof Response>
    }



    export namespace FilterValues {

        export const Request = Scope.extend({
            property: Property.ApiName,
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            values: Property.Value.unwrap().array(),
        })
        export type Response = z.infer<typeof Response>
    }
}
