import { z } from "zod"

export const Count = z.number().int().nonnegative()

export const Page = z.object({
    limit:  z.number().int().min(1).max(100).default(25),
    offset: Count.default(0),
}).prefault({})
