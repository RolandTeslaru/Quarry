import { z } from "zod"
import { Foundations } from "../../Foundations"
import { ObjectType } from "../ObjectType"
import { Property } from "../Property"


// One input of an action type's form.
export namespace Parameter {

    // camelCase, unique within its action type: `severity`.
    export const ApiName = Foundations.ApiName.generateSchema("ActionType.Parameter", "A parameter", "camelCase")
    export type  ApiName = z.infer<typeof ApiName>

    // A property's type, or `objectRef`: one object picked in the form.
    export const Type = z.enum([...Property.Type.options, "objectRef"])
    export type  Type = z.infer<typeof Type>

    // What every parameter has
    const Base = z.object({
        displayName: z.string().min(1),
        description: z.string().nullable(),
        required:    z.boolean(),
    })

    export const ForeignKey = z.object({
        objectTypeRid: ObjectType.Rid,
    })
    export type ForeignKey = z.infer<typeof ForeignKey>

    // Semantic resolves the target when the definition is saved. The submitted value keeps its property type.
    export const Primitive = Base.extend({
        type:       Property.Type,
        foreignKey: ForeignKey.optional(),
    })

    // An object picked in the form, of this object type: its value is the object's primary key
    export const ObjectRef = Base.extend({
        type:          z.literal("objectRef"),
        objectTypeRid: ObjectType.Rid,
    })

    export const Schema = z.discriminatedUnion("type", [Primitive, ObjectRef])



    export function getObjectTypeRid(parameter: Parameter): ObjectType.Rid | undefined {
        if (parameter.type === "objectRef")
            return parameter.objectTypeRid

        return parameter.foreignKey?.objectTypeRid
    }
}
export type Parameter = z.infer<typeof Parameter.Schema>
