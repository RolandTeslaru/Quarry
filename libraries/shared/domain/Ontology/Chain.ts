import { z } from "zod"
import { Link } from "./Link"
import { Object as OntologyObject } from "./Object"

import Reference = OntologyObject.Reference

// One route from object to linked object, without branches: Person A → Company B → Company C.
export namespace Chain {

    const Route = z.object({
        start: Reference.Schema,            // a link can be followed from either end
        links: Link.Schema.array().min(1),
    })
    type Route = z.infer<typeof Route>

    export const Schema = Route.refine(isConnected, "Each link must continue from the last object")



    /** The objects it goes through, the start first. */
    export function getObjects({ start, links }: Route): Reference[] {

        const objects = [start]

        let end = start

        for (const link of links) {
            end = getOtherEnd(link, end)
            objects.push(end)
        }

        return objects
    }



    function isConnected({ start, links }: Route): boolean {

        let end = start

        for (const link of links) {
            if (!isSame(link.from, end) && !isSame(link.to, end))
                return false

            end = getOtherEnd(link, end)
        }

        return true
    }



    function getOtherEnd(link: Link, object: Reference): Reference {
        return isSame(link.from, object) ? link.to : link.from
    }



    function isSame(a: Reference, b: Reference): boolean {
        return Reference.getKey(a) === Reference.getKey(b)
    }
}
export type Chain = z.infer<typeof Chain.Schema>
