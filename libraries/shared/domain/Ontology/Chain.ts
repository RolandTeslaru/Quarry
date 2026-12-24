import { z } from "zod"
import { Link } from "./Link"
import { Object as OObject } from "./Object"

// One route from object to linked object, without branches: Person A → Company B → Company C.
export namespace Chain {

    const Route = z.object({
        start: OObject.Rid,                 // a link can be followed from either end
        links: Link.Schema.array().min(1),
    })
    type Route = z.infer<typeof Route>

    export const Schema = Route.refine(isConnected, "Each link must continue from the last object")



    /** The objects it goes through, the start first. */
    export function getObjects({ start, links }: Route): OObject.Rid[] {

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
            if (link.from !== end && link.to !== end)
                return false

            end = getOtherEnd(link, end)
        }

        return true
    }



    function getOtherEnd(link: Link, object: OObject.Rid): OObject.Rid {
        return link.from === object ? link.to : link.from
    }
}
export type Chain = z.infer<typeof Chain.Schema>
