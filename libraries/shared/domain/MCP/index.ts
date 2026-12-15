import { z } from "zod"
import type { Foundations } from "../Foundations"
import * as SkillMod from "./Skill"


export namespace MCP {

    export import Skill = SkillMod.Skill



    export namespace Tool {

        export const Name = z.string()
            .regex(/^quarry_[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/)
            .max(64)
            .brand("MCP.Tool.Name")

        export type Name = z.infer<typeof Name>
    }



    export namespace Page {

        export const Request = z.object({
            offset: z.number().int().nonnegative().default(0),
            limit:  z.number().int().min(1).max(100).default(20),
        })
        export type Request = z.infer<typeof Request>

        export const NextOffset = z.number().int().nonnegative().nullable()



        export function select<T>(rows: readonly T[], request: Request) {
            const { offset, limit } = request

            const end = offset + limit

            return {
                items:      rows.slice(offset, end),
                nextOffset: end < rows.length ? end : null,
            }
        }
    }



    export namespace Handle {

        export const LIFETIME_MINUTES = 30

        export function generateSchema<Rid extends Foundations.Rid>() {
            return z.string().regex(/^[A-Za-z0-9_-]{12}$/).brand<Rid>()
        }
    }
    export type Handle<Rid extends Foundations.Rid> = z.infer<ReturnType<typeof Handle.generateSchema<Rid>>>
}
