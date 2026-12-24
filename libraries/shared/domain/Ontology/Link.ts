import { z } from "zod"
import { LinkType } from "./LinkType"
import { Object as OntologyObject } from "./Object"

import Reference = OntologyObject.Reference

// One instance of a link type: a real connection between two objects, the same whichever of them it's read from.
export namespace Link {

    export const Schema = z.object({
        linkTypeRid: LinkType.Rid,
        from:        Reference.Schema,
        to:          Reference.Schema,
        via:         Reference.Schema.optional(),       // the relationship object joining them, if the link type has one
        viaSide:     LinkType.SideKey.optional(),       // the side `via` itself stands on, for a link read from it
    })

    export function getKey({ linkTypeRid, from, to, via, viaSide }: Link): string {
        return JSON.stringify([
            linkTypeRid,
            Reference.getKey(from),
            Reference.getKey(to),
            via && Reference.getKey(via),
            viaSide,
        ])
    }
}
export type Link = z.infer<typeof Link.Schema>
