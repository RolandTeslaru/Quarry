import { z } from "zod"
import type { Foundations } from "../Foundations"


export namespace MCP {

    export namespace Tool {

        export const Name = z.string()
            .regex(/^quarry_[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/)
            .max(64)
            .brand("MCP.Tool.Name")

        export type Name = z.infer<typeof Name>
    }

    export namespace Handle {

        export const LIFETIME_MINUTES = 30

        export function generateSchema<Rid extends Foundations.Rid>() {
            return z.string().regex(/^[A-Za-z0-9_-]{12}$/).brand<Rid>()
        }
    }
    export type Handle<Rid extends Foundations.Rid> = z.infer<ReturnType<typeof Handle.generateSchema<Rid>>>
}
