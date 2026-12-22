import { z } from "zod"
import { TabularSchema } from "../Dataset/TabularSchema"
import { Property } from "../Ontology/Property"
import { Generation } from "../Ontology/Generation"

// A generation job, as Holocron's runner runs it in the Python transforms image: Quarry's own module, given its
// handoff on stdin, loads the object type's merged dataset into the generation its runner opened, fills its search
// index, then exits. The runner commits the generation if it exits 0, and aborts it otherwise.
export namespace GenerationJob {

    export const COMMAND = ["python", "-m", "quarry.holocron.generation"]

    export const Handoff = z.object({
        files:      z.string().array(),                                          // the merged dataset's version, signed
        schema:     TabularSchema.Schema,                                         // how to read them
        properties: z.record(Property.ApiName, z.object({ column: z.string() })),     // each property ← its column
        connection: Generation.Open.Response,                                    // its table, and a login scoped to it
    })
    export type  Handoff = z.infer<typeof Handoff>
}
