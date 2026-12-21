import { z } from "zod"
import { Foundations } from "../Foundations"

export namespace Sweep {

    export namespace RetiredGenerations {

        export const Result = z.object({
            dropped: z.number().int(),
            failed:  z.number().int(),
        })
        export type Result = z.infer<typeof Result>

        export const Definition = Foundations.Sweep.define({
            service: "ontology-storage",
            name:    "retired-generations",
            result:  Result,
            every:   12 * 60 * 60_000,
        })
    }
}
