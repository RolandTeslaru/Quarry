import { z } from "zod"
import { LinkType } from "../LinkType"
import { ObjectType as ObjectTypeD } from "../ObjectType"
import { Property as PropertyD } from "../Property"

export const Scope = z.strictObject({
    text: z.string().trim().max(512).default(""),

    get filters() {
        return Filter.Schema.array().max(32).default([])
    },
})
export type Scope = z.infer<typeof Scope>



export namespace Filter {

    // Objects of any of these types.
    export const ObjectType = z.object({
        type: z.literal("objectType"),
        rids: ObjectTypeD.Rid.array().min(1),
    })
    export type ObjectType = z.infer<typeof ObjectType>



    // Objects by their value for one property.
    export namespace Property {

        const Base = z.object({
            type:          z.literal("property"),
            objectTypeRid: ObjectTypeD.Rid,
            property:      PropertyD.ApiName,
        })

        export const Schema = z.union([
            Base.extend({
                operator: z.literal("in"),
                values:   PropertyD.Value.unwrap().array().min(1),
            }),
            Base.extend({
                operator: z.literal("contains"),
                value:    z.string().min(1).max(512),
            }),
            Base.extend({
                operator: z.literal("range"),
                from:     z.union([z.number(), z.string()]).optional(),
                to:       z.union([z.number(), z.string()]).optional(),
            }).refine(range => range.from !== undefined || range.to !== undefined, "A range needs a bound"),
            Base.extend({
                operator: z.enum(["present", "missing"]),
            }),
        ])
    }
    export type Property = z.infer<typeof Property.Schema>



    // Objects with a link to one the target scope matches.
    export namespace LinkedTo {

        export const Link = z.strictObject({
            linkTypeRid:  LinkType.Rid,
            direction:    LinkType.Direction.default("both"),
            backingScope: Scope.optional(),         // on the object that stores the link, if one does
        })
        export type Link = z.infer<typeof Link>

        export const Schema = z.strictObject({
            type:        z.literal("linkedTo"),
            links:       Link.array().min(1).optional(),        // any of them; without it, any link at all
            targetScope: Scope,
        })
    }
    export type LinkedTo = z.infer<typeof LinkedTo.Schema>



    // Objects that another type's matching objects point to with a foreign key.
    export const ReferencedBy = z.object({
        type:          z.literal("referencedBy"),
        objectTypeRid: ObjectTypeD.Rid,
        property:      PropertyD.ApiName,
        filters:       Property.Schema.array().min(1),
    })
    export type ReferencedBy = z.infer<typeof ReferencedBy>



    export const Schema = z.union([ObjectType, Property.Schema, LinkedTo.Schema, ReferencedBy])
}
export type Filter = z.infer<typeof Filter.Schema>
