import { z } from "zod"
import { LinkType } from "./LinkType"
import { Object as OObject } from "./Object"

// One instance of a link type: a real connection between two objects, the same whichever of them it's read from.
export namespace Link {

    // A link has no row of its own, so its ID is made of what it joins. Get it with getId; it isn't a field.
    export const Id = z.string().brand("Ontology.Link.Id")
    export type  Id = z.infer<typeof Id>

    export const Schema = z.object({
        linkTypeRid: LinkType.Rid,
        from:        OObject.Rid,
        to:          OObject.Rid,

        // The object joining them, if the link type has one: the Membership between a Person and a Party.
        intermediary: z.object({
            objectRid: OObject.Rid,
            side:      LinkType.SideKey.optional(),     // the end it takes itself, in a link read from it: Membership → Party
        }).optional(),
    })

    export function getId({ linkTypeRid, from, to, intermediary }: Link): Id {
        return Id.parse(JSON.stringify([
            linkTypeRid,
            from,
            to,
            intermediary?.objectRid,
            intermediary?.side,
        ]))
    }
}
export type Link = z.infer<typeof Link.Schema>
