import { z } from "zod"
import type { Rid } from "./Rid"

/** A list, a page at a time. Its last page has no next one: null. */
export namespace Pagination {

    interface Limits {
        limit?: number      // when none is asked for
        max?:   number
    }

    // Coerced: a GET's query string only has text.
    const generateLimit = ({ limit = 25, max = 100 }: Limits) =>
        z.coerce.number<number>().int().min(1).max(max).default(limit)



    /** Skips rows: for results in a ranked or computed order. The further the page, the slower. */
    export namespace Offset {

        export const Next = z.number().int().nonnegative().nullable()

        export const generateSchema = (limits: Limits = {}) => z.object({
            limit:  generateLimit(limits),
            offset: z.coerce.number<number>().int().nonnegative().default(0),
        })
    }



    /** Continues before the last item seen: for lists that grow at the top. New items don't shift its pages. */
    export namespace Cursor {

        export const generateSchema = <T extends z.ZodType<Rid>>(rid: T, limits: Limits = {}) => z.object({
            limit:  generateLimit(limits),
            before: rid.optional(),
        })
    }
}
