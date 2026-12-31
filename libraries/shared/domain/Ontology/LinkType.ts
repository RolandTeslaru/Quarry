import { z } from "zod"
import { Foundations } from "../Foundations"
import { Resource } from "../Library/Resource"
import { Dataset } from "../Dataset/Dataset"
import { Ontology } from "./Ontology"
import { ObjectType } from "./ObjectType"
import { Property } from "./Property"

// A relationship between two object types: Officer → Company. Ontology.Link is one instance of it, between two
// objects. It points from `from` to `to`, and can be followed either way.
export namespace LinkType {

    export type  Rid = Foundations.Rid<"ontology", "link-type">
    export const Rid = Foundations.Rid.generateSchema("ontology", "link-type")
    export const createRid = () => Foundations.Rid.create("ontology", "link-type")

    // `company` in `officer.company`. No other link or property of that object type can use it.
    export const ApiName = Foundations.ApiName.generateSchema("LinkType", "A link", "camelCase")
    export type  ApiName = z.infer<typeof ApiName>

    // Which end. The object type can't tell: in Person → Person, both ends have the same one.
    export const SideKey = z.enum(["from", "to"])
    export type  SideKey = z.infer<typeof SideKey>

    export const getOtherSide = (side: SideKey): SideKey => side === "from" ? "to" : "from"



    // Forward follows the declared from → to direction, whichever side holds the foreign key.
    export const Direction = z.enum(["forward", "reverse", "both"])
    export type  Direction = z.infer<typeof Direction>

    export function getSides(direction: Direction): SideKey[] {
        switch (direction) {
            case "forward": return ["from"]
            case "reverse": return ["to"]
            case "both":    return SideKey.options
        }
    }



    // The object type at one end, and what you call the objects you reach from it. For Officer → Company:
    //
    //   from: Officer, "Company",  company
    //   to:   Company, "Officers", officers
    export namespace Side {

        export const Schema = z.object({
            objectTypeRid: ObjectType.Rid,
            displayName:   z.string().min(1),
            apiName:       ApiName,
        })
    }
    export type Side = z.infer<typeof Side.Schema>



    // Where the linked pairs are stored.
    export namespace Backing {

        // The object type on `side` has a property holding the other's primary key: each Officer has a `companyId`.
        // One-to-many, unless `oneToOne`: a Company with a single Officer.
        export const ForeignKey = z.object({
            kind:       z.literal("foreign-key"),
            foreignKey: z.object({
                side:     SideKey,
                property: Property.ApiName,
            }),
            oneToOne:   z.boolean(),
        })

        // A dataset with a row per pair: `officer_id, board_id`. Many-to-many.
        export const JoinDataset = z.object({
            kind:       z.literal("dataset"),
            datasetRid: Dataset.Rid,
            columns:    z.object({
                from: z.string().min(1),
                to:   z.string().min(1),
            }),
        })

        // An object type in between, with a key to each end: a Membership has a `personId`, a `partyId`, and its own
        // role and dates. Many-to-many.
        export const IntermediaryObject = z.object({
            kind:          z.literal("object"),
            objectTypeRid: ObjectType.Rid,
            foreignKeys:   z.object({
                from: Property.ApiName,
                to:   Property.ApiName,
            }),
        })

        export const Schema = z.discriminatedUnion("kind", [ForeignKey, JoinDataset, IntermediaryObject])
    }
    export type Backing = z.infer<typeof Backing.Schema>



    export const Schema = Resource.Base.extend({
        rid:         Rid,
        type:        z.literal("link-type"),
        parentRid:   Resource.Rid,
        ontologyRid: Ontology.Rid,
        sides:       z.object({
            from: Side.Schema,
            to:   Side.Schema,
        }),
        backing:     Backing.Schema,
    })

    type Definition = Pick<LinkType, "sides" | "backing">

    // A foreign key as it is between two object types: the holder's property has the target's primary key.
    export interface ForeignKey {
        holderRid: ObjectType.Rid
        property:  Property.ApiName
        targetRid: ObjectType.Rid
    }



    // How many objects a side leads to.
    export function getCardinality(backing: z.input<typeof Backing.Schema>, side: SideKey): "one" | "many" {

        if (backing.kind !== "foreign-key")
            return "many"

        if (backing.oneToOne || backing.foreignKey.side === side)
            return "one"

        return "many"
    }



    // Both ends', and the intermediary's if there is one.
    export function getObjectTypeRids({ sides, backing }: Definition): ObjectType.Rid[] {

        const rids = new Set([sides.from.objectTypeRid, sides.to.objectTypeRid])

        if (backing.kind === "object")
            rids.add(backing.objectTypeRid)

        return [...rids]
    }



    // An intermediary has two. A join dataset has none: its keys are columns, not properties.
    export function getForeignKeys({ sides, backing }: Definition): ForeignKey[] {

        if (backing.kind === "foreign-key") {
            const { side, property } = backing.foreignKey

            return [{
                holderRid: sides[side].objectTypeRid,
                property,
                targetRid: sides[getOtherSide(side)].objectTypeRid,
            }]
        }

        if (backing.kind === "object")
            return SideKey.options.map(side => ({
                holderRid: backing.objectTypeRid,
                property:  backing.foreignKeys[side],
                targetRid: sides[side].objectTypeRid,
            }))

        return []
    }



    // The properties of one object type that hold this link type's keys.
    export function getKeyProperties(definition: Definition, objectTypeRid: ObjectType.Rid): Property.ApiName[] {
        return getForeignKeys(definition)
            .filter(key => key.holderRid === objectTypeRid)
            .map(key => key.property)
    }
}
export type LinkType = z.infer<typeof LinkType.Schema>
