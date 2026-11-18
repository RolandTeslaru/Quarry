import { z } from "zod"
import { ObjectType } from "../ObjectType"
import { Property } from "../Property"
import { Mapping } from "./Mapping"
import { Parameter } from "./Parameter"


// One thing a submission writes, by kind. An action type has one or more, in order.
export namespace Effect {

    const Mappings = z.record(Property.ApiName, Mapping.Schema)

    // What every effect has: the object type it writes, and where each property's new value comes from
    const Base = z.object({
        objectTypeRid: ObjectType.Rid,
        mappings:      Mappings,
    })

    // A new object: its mappings must give the primary key
    export const Create = Base.extend({
        kind: z.literal("create"),
    })

    // The object its object parameter picks: only the properties it maps are written
    export const Modify = Base.extend({
        kind:            z.literal("modify"),
        objectParameter: Parameter.ApiName,
    })

    // The object picked, or a new one when the object parameter, optional here, is left empty
    export const CreateOrModify = Base.extend({
        kind:            z.literal("create-or-modify"),
        objectParameter: Parameter.ApiName,
    })

    // The object its object parameter picks. It writes no properties, so it maps none
    export const Delete = Base.omit({ mappings: true }).extend({
        kind:            z.literal("delete"),
        objectParameter: Parameter.ApiName,
    })

    export const Schema = z.discriminatedUnion("kind", [Create, Modify, CreateOrModify, Delete])
}
export type Effect = z.infer<typeof Effect.Schema>
