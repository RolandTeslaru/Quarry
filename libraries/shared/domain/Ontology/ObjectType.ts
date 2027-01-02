import { z } from "zod"
import { Foundations } from "../Foundations"
import { Resource } from "../Library/Resource"
import { Dataset } from "../Dataset/Dataset"
import { Ontology } from "./Ontology"
import { Property } from "./Property"

// A kind of thing: Officer, Company. Backed by one dataset, where each row is one object (Ontology.Object).
export namespace ObjectType {

    export type  Rid = Foundations.Rid<"ontology", "object-type">
    export const Rid = Foundations.Rid.generateSchema("ontology", "object-type")

    // A new one, unless it's given the locator of one that exists.
    export const createRid = (locator?: Foundations.Rid.Locator) =>
        Foundations.Rid.create("ontology", "object-type", locator)

    // `OffshoreEntity`: PascalCase, singular, unique within the ontology.
    export const ApiName = Foundations.ApiName.generateSchema("ObjectType", "An object type", "PascalCase")
    export type  ApiName = z.infer<typeof ApiName>

    // A standard-ui icon and a palette token, never a hex value.
    export const Ui = z.object({
        icon:  z.string().min(1),
        color: z.string().min(1),
    })
    export type  Ui = z.infer<typeof Ui>

    // Whether Holocron has set up its indexing pipeline yet.
    export const Initialization = z.enum(["pending", "initialized", "failed"])
    export type  Initialization = z.infer<typeof Initialization>

    // Its initialization until that's done, then how its pipeline's latest run went. Lists sort by it in this order:
    // what needs attention first.
    export const Status = z.enum([
        "setup-failed",
        "indexing-failed",
        "not-indexed",
        "initializing",
        "indexing",
        "indexed",
    ])
    export type  Status = z.infer<typeof Status>



    export const Schema = Resource.Base.extend({
        rid:                 Rid,
        type:                z.literal("object-type"),
        parentRid:           Resource.Rid,
        ontologyRid:         Ontology.Rid,

        apiName:             ApiName,
        pluralDisplayName:   z.string().min(1),                             // the singular is the resource's name
        ui:                  Ui,

        backingDatasetRid:   Dataset.Rid,
        properties:          z.record(Property.ApiName, Property.Schema),   // in display order
        primaryKey:          Property.ApiName,                              // the property that identifies an object
        titleProperty:       Property.ApiName,                              // the property shown as its title

        initialization:      Initialization,
        initializationError: z.string().nullable(),
    })



    // What a list or a picker shows.
    export namespace Meta {

        export const Schema = ObjectType.Schema
            .omit({
                properties:  true,
                description: true,
            })
            .extend({
                propertyCount: z.number().int(),
            })
    }
    export type Meta = z.infer<typeof Meta.Schema>
}
export type ObjectType = z.infer<typeof ObjectType.Schema>
