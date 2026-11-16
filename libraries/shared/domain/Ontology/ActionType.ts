import { z } from "zod"
import { Foundations } from "../Foundations"
import { Resource } from "../Library/Resource"
import { Ontology } from "./Ontology"
import { ObjectType } from "./ObjectType"
import { Property } from "./Property"


// A way to change one object type's objects: a form people submit. Its parameters are the form; its effects say what
// a submission writes, in order, all of it in one transaction. An effect, by kind:
//
//   create            a new object. Its mappings must give the primary key.
//   modify            the object its object parameter picks. Only the properties it maps are written.
//   create-or-modify  the object picked, or a new one when none is.
//   delete            the object picked. No mappings.
//
// A mapping gives a property its value from a parameter, a static value, the current user, the current time, or a
// generated ID. A library resource, like its object type: who may submit it is Gatekeeper's, on the action type.
export namespace ActionType {

    export type  Rid = Foundations.Rid<"ontology", "action-type">
    export const Rid = Foundations.Rid.generateSchema("ontology", "action-type")
    export const createRid = () => Foundations.Rid.create("ontology", "action-type")

    // camelCase, a verb first, unique within the ontology: `closeTicket`.
    export const ApiName = z.string()
        .max(100)
        .regex(/^[a-z][A-Za-z0-9]*$/, "An action type's API name is camelCase: a lowercase letter, then letters and digits")
    export type  ApiName = z.infer<typeof ApiName>

    export const Kind = z.enum(["create", "modify", "create-or-modify", "delete"])
    export type  Kind = z.infer<typeof Kind>



    // ─── Parameter ──────────────────────────────────────────────────────────
    // One input of the form.
    export namespace Parameter {

        // camelCase, unique within its action type: `severity`.
        export const ApiName = z.string()
            .max(100)
            .regex(/^[a-z][A-Za-z0-9]*$/, "A parameter's API name is camelCase: a lowercase letter, then letters and digits")
        export type  ApiName = z.infer<typeof ApiName>

        // A property's type, or `object`: one object of the action type's object type, picked in the form.
        export const Type = z.enum([...Property.Type.options, "object"])
        export type  Type = z.infer<typeof Type>

        export const Schema = z.object({
            displayName: z.string().min(1),
            description: z.string().nullable(),
            type:        Type,
            required:    z.boolean(),
        })
    }
    export type Parameter = z.infer<typeof Parameter.Schema>



    // ─── Mapping ────────────────────────────────────────────────────────────
    // Where a property's new value comes from.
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



    // ─── Effect ─────────────────────────────────────────────────────────────
    // One thing a submission writes, by kind. An action type has one or more, in order.
    export namespace Effect {

        const Mappings = z.record(Property.ApiName, Mapping.Schema)

        // A new object: its mappings must give the primary key
        export const Create = z.object({
            kind:     z.literal("create"),
            mappings: Mappings,
        })

        // The object its object parameter picks: only the properties it maps are written
        export const Modify = z.object({
            kind:            z.literal("modify"),
            objectParameter: Parameter.ApiName,
            mappings:        Mappings,
        })

        // The object picked, or a new one when the object parameter, optional here, is left empty
        export const CreateOrModify = z.object({
            kind:            z.literal("create-or-modify"),
            objectParameter: Parameter.ApiName,
            mappings:        Mappings,
        })

        // The object its object parameter picks
        export const Delete = z.object({
            kind:            z.literal("delete"),
            objectParameter: Parameter.ApiName,
        })

        export const Schema = z.discriminatedUnion("kind", [Create, Modify, CreateOrModify, Delete])
    }
    export type Effect = z.infer<typeof Effect.Schema>



    // ─── Action type ────────────────────────────────────────────────────────
    export const Schema = Resource.Base.extend({
        rid:           Rid,
        type:          z.literal("action-type"),
        parentRid:     Resource.Rid,
        ontologyRid:   Ontology.Rid,
        apiName:       ApiName,
        ui:            ObjectType.Ui,
        objectTypeRid: ObjectType.Rid,
        parameters:    z.record(Parameter.ApiName, Parameter.Schema),     // in form order
        effects:       Effect.Schema.array().min(1),                      // in order
    })

    // What creating sets and replacing changes. Its name, description and place are the Library's.
    export const Definition = Schema.pick({
        apiName:       true,
        ui:            true,
        objectTypeRid: true,
        parameters:    true,
        effects:       true,
    })
    export type  Definition = z.infer<typeof Definition>
}
export type ActionType = z.infer<typeof ActionType.Schema>
