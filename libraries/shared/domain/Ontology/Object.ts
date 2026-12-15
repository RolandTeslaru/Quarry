import { z } from "zod"
import { Foundations } from "../Foundations"
import { ObjectType } from "./ObjectType"


// One thing of an object type: a row of its backing dataset with its edits applied. Found by its object type and
// its primary key. Slim for now: only how an object is identified. Declared under another name, exported as `Object`:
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
    }
    export type Reference = z.infer<typeof Reference.Schema>
}
export { OntologyObject as Object }
