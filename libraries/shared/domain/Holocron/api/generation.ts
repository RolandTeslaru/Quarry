import { z } from "zod"
import { ObjectType } from "../../Ontology/ObjectType"
import { Generation as GenerationD } from "../Generation"


// An object type's generations, as its generation job's runner opens and finishes them (Holocron's ForgeJobRunnerService),
// with the job's scoped token.
//
// Opening hands out a lease: commit and abort must bring it back. A generation another open has replaced since (its
// job given up on) is no longer this lease's, so a late commit or abort from it changes nothing (docs/design/holocron.md §5).
export namespace Generation {

    // The next generation's empty table, and a login that may only INSERT into it.
    export namespace Open {

        // Where the job's container reaches the index server, as whom, the one table it loads, and its lease.
        export const Response = z.object({
            lease:    GenerationD.Lease,
            host:     z.string(),
            port:     z.number().int().positive(),
            database: z.string(),
            user:     z.string(),
            password: z.string(),
            schema:   z.string(),
            table:    z.string(),
        })
        export type  Response = z.infer<typeof Response>
    }

    // The open generation goes live: loaded from its one source dataset, at the version Forge pinned for the job.
    export namespace Commit {

        export const Request = z.object({
            lease:  GenerationD.Lease,
            source: GenerationD.Source,
        })
        export type  Request = z.infer<typeof Request>
    }

    // The open generation dropped, and its login: the job's own, given up on.
    export namespace Abort {

        export const Request = z.object({ lease: GenerationD.Lease })
        export type  Request = z.infer<typeof Request>
    }
}
