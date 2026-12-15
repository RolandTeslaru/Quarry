import { z } from "zod"

export namespace Skill {

    export namespace Meta {

        export const Schema = z.object({
            name:        z.string(),
            description: z.string(),
            uri:         z.string(),
        })
    }
    export type Meta = z.infer<typeof Meta.Schema>



    export namespace List {

        export const Response = z.object({ skills: Meta.Schema.array() })
        export type Response = z.infer<typeof Response>
    }



    export namespace Read {

        export const Request = Meta.Schema.pick({ name: true })
        export type Request = z.infer<typeof Request>

        export const Response = Request.extend({ markdown: z.string() })
        export type Response = z.infer<typeof Response>
    }
}
