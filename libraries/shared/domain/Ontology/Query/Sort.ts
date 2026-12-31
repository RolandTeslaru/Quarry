import { z } from "zod"
import { Foundations } from "../../Foundations"
import { Property } from "../Property"

const Direction = Foundations.Sort.Direction.default("asc")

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
