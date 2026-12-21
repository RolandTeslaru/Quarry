import { z } from "zod"
import { Foundations } from "../Foundations"
import { ObjectType } from "./ObjectType"
import { Property } from "./Property"


// One thing of an object type: a row of its backing dataset with its edits applied. Found by its object type and
// its primary key. Declared under another name and exported as `Object` because
// a namespace named Object hides the built-in Object in its own compiled file, and CommonJS output then fails to load.
export namespace OntologyObject {

    // Nothing assigns one yet: edits, actions and indexes all go by the PK.
    export type  Rid = Foundations.Rid<"ontology", "object">
    export const Rid = Foundations.Rid.generateSchema("ontology", "object")

    // Its primary key's value, as text whatever the key property's type: `bmwseries4`, `1042`. Unique within its
    // object type and never changed: another value is another object.
    export const PK = z.string().min(1).brand("Object.PK")
    export type  PK = z.infer<typeof PK>

    export namespace Reference {

        export const Schema = z.object({
            objectTypeRid: ObjectType.Rid,
            primaryKey:    PK,
        })

        export const getKey = (object: Reference) => `${object.objectTypeRid}:${object.primaryKey}`
    }
    export type Reference = z.infer<typeof Reference.Schema>



    export namespace Instance {

        export const Schema = z.object({
            object:     Reference.Schema,
            title:      z.string(),
            properties: z.record(Property.ApiName, Property.Value),
        })
    }
    export type Instance = z.infer<typeof Instance.Schema>



    export namespace Meta {

        export const Schema = Instance.Schema.pick({
            object: true,
            title:  true,
        })
    }
    export type Meta = z.infer<typeof Meta.Schema>
}
export { OntologyObject as Object }
