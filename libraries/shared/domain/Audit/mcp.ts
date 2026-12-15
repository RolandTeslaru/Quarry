import { z } from "zod"
import { AccessEvent } from "./AccessEvent"
import { AccessEvent as API } from "./api/access-event"



export namespace MCP {

    export namespace List {

        export const Request = API.List.Request.pick({
            resourceRid: true,
            userRid:     true,
            action:      true,
            before:      true,
        }).extend({
            limit: API.List.Request.shape.limit.removeDefault().max(100).default(20),
        })
        export type Request = z.infer<typeof Request>

        export const Response = z.object({
            events: AccessEvent.Schema.pick({
                id:           true,
                resourceRid:  true,
                resourceName: true,
                action:       true,
            }).extend({
                at:      z.iso.datetime(),
                userRid: AccessEvent.Schema.shape.userRid.in,
            }).array(),
            nextBefore: z.number().int().nullable(),
        })
        export type Response = z.infer<typeof Response>
    }
}
