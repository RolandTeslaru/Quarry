import { z } from "zod"
import { LinkType } from "./LinkType"
import { ObjectType } from "./ObjectType"

export namespace View {

    export const Schema = z.object({
        objectTypes: z.record(ObjectType.Rid, ObjectType.Meta.Schema),
        linkTypes:   z.record(LinkType.Rid, LinkType.Schema),
    })
}
export type View = z.infer<typeof View.Schema>
