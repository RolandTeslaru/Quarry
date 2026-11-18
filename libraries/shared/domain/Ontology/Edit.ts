import { z } from "zod"
import { Foundations } from "../Foundations"
import { User } from "../Identity/User"
import { ActionType } from "./ActionType"
// Not under its own name: that would hide the built-in Object in this file.
import { Object as OntologyObject } from "./Object"
import { ObjectType } from "./ObjectType"
import { Property } from "./Property"


// One change to one object, written by an action: an entry of the edit queue. The object is named by its object
// type's RID and its PK (Ontology.Object). An edit, by kind:
//
//   create  a new object, with the properties it's given.
//   modify  only the properties it names. One set to null is emptied; one left out is untouched.
//   delete  the object gone. It names no properties.
//
// Edits are never changed once written. An object is its backing row with its edits applied in sequence order.
export namespace Edit {

    // Not a library resource: Gatekeeper never sees one.
    export type  Rid = Foundations.Rid<"ontology", "edit">
    export const Rid = Foundations.Rid.generateSchema("ontology", "edit")
    export const createRid = () => Foundations.Rid.create("ontology", "edit")

    // Its action's place in its object type's queue: each object type counts its own actions, 1, 2, 3, with no gaps.
    // Every edit of one action on that type shares it, so nothing reads half an action.
    export const Sequence = z.number().int().positive().brand("Edit.Sequence")
    export type  Sequence = z.infer<typeof Sequence>

    export const Kind = z.enum(["create", "modify", "delete"])
    export type  Kind = z.infer<typeof Kind>



    export const Schema = z.object({
        rid:           Rid,
        sequence:      Sequence,
        actionTypeRid: ActionType.Rid,                                 // the action type that wrote it
        objectTypeRid: ObjectType.Rid,
        primaryKey:    OntologyObject.PK,                              // the object it changes
        kind:          Kind,
        properties:    z.record(Property.ApiName, Property.Value),     // what it sets: empty for a delete
        createdBy:     User.Rid,                                       // who ran the action
        createdAt:     z.coerce.date(),
    })

    // An edit as an action makes it, before the edit queue gives it its place.
    export type Draft = Omit<z.infer<typeof Schema>, "sequence" | "createdAt">
}
export type Edit = z.infer<typeof Edit.Schema>
