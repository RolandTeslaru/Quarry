import { z } from "zod"

/** How a list is ordered: by one of the fields it allows, the first unless asked otherwise. */
export namespace Sort {

    export const Direction = z.enum(["asc", "desc"])
    export type  Direction = z.infer<typeof Direction>

    export const generateSchema = <const By extends string>(fields: readonly [By, ...By[]]) => z.object({
        by:        z.enum(fields),
        direction: Direction,
    })
}
