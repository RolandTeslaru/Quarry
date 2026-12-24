import { z } from "zod"
import { Foundations } from "../Foundations"
import { ObjectType } from "./ObjectType"
import { Property } from "./Property"

// One thing of an object type: a row of its backing dataset, with its edits applied.
export namespace OntologyObject {

    // Its primary key's value, always as text: `bmwseries4`, `1042`. Another value is another object.
    export const PK = z.string().min(1).brand("Object.PK")
    export type  PK = z.infer<typeof PK>

    const LOCATOR = /[0-9a-f-]{36}:[\s\S]+/

    // <object type's UUID>:<primary key>
    export const Locator = Foundations.Rid.Locator
        .regex(new RegExp(`^${LOCATOR.source}$`))
        .brand("Ontology.Object.Locator")
    export type  Locator = z.infer<typeof Locator>

    // Made from its type and primary key, not generated, so reindexing never changes it.
    export type  Rid = Foundations.Rid<"ontology", "object">
    export const Rid = Foundations.Rid.generateSchema("ontology", "object", LOCATOR)



    export function createRid(objectTypeRid: ObjectType.Rid, primaryKey: PK): Rid {

        const { locator } = Foundations.Rid.unpack(objectTypeRid)

        return Foundations.Rid.create("ontology", "object", `${locator}:${primaryKey}` as Locator)
    }



    export function getTypeRid(rid: Rid): ObjectType.Rid {

        const { locator } = Foundations.Rid.unpack(rid)
        const [uuid]      = locator.split(":")

        return ObjectType.createRid(uuid as Foundations.Rid.Locator)
    }



    export function getPrimaryKey(rid: Rid): PK {

        const { locator } = Foundations.Rid.unpack(rid)

        // Only the first colon separates them: a primary key can have more.
        return locator.slice(locator.indexOf(":") + 1) as PK
    }



    export const Schema = z.object({
        rid:        Rid,
        title:      z.string(),
        properties: z.record(Property.ApiName, Property.Value),
    })



    export namespace Meta {

        export const Schema = OntologyObject.Schema.pick({
            rid:   true,
            title: true,
        })
    }
    export type Meta = z.infer<typeof Meta.Schema>
}
export type OntologyObject = z.infer<typeof OntologyObject.Schema>

// Not declared as `Object`: that would hide the built-in one in this file's CommonJS output, which then fails to load.
export { OntologyObject as Object }
