import { z } from "zod"
import { Property } from "../Property"
import { Parameter } from "./Parameter"


// Where a property's new value comes from, when an effect writes it.
export namespace Mapping {

    // A parameter of the property's type
    export const FromParameter = z.object({
        from:      z.literal("parameter"),
        parameter: Parameter.ApiName,
    })

    // Fixed: never in the form.
    export const Static = z.object({
        from:  z.literal("static"),
        value: Property.Value,
    })

    // The submitting user's RID: string properties only
    export const CurrentUser = z.object({
        from: z.literal("current-user"),
    })

    // When the action starts executing: timestamp properties only
    export const CurrentTime = z.object({
        from: z.literal("current-time"),
    })

    // A new UUID: a create's string primary key only
    export const Generated = z.object({
        from: z.literal("generated"),
    })

    export const Schema = z.discriminatedUnion("from", [FromParameter, Static, CurrentUser, CurrentTime, Generated])
}
export type Mapping = z.infer<typeof Mapping.Schema>
