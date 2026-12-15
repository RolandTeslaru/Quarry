import { z } from "zod"
import { Foundations } from "../Foundations"
import { Dataset } from "../Dataset/Dataset"
import { ObjectType } from "./ObjectType"
import { LinkType } from "./LinkType"


// One build of an indexed type: its objects from one version of its merged dataset, held by each index kind (the
// tabular index's table `ot_<uuid>_g<n>`). Numbered per type and branch, never reused. Kept in ontology_storage.generation
// (docs/design/holocron.md §5):
//
//   open      its job is loading it; its lease is what its commit or abort must bring back
//   live      what reads see: one per type and branch
//   retired   was live, replaced by a newer one
//   aborted   ended before going live: aborted by its job, or replaced by a newer open
export namespace Generation {

    export const Status = z.enum(["open", "live", "retired", "aborted"])
    export type  Status = z.infer<typeof Status>

    // An open generation's fencing token: a commit or an abort brings it back, and one another open replaced since no
    // longer answers.
    export const Lease = z.string().uuid()
    export type  Lease = z.infer<typeof Lease>

    // Generated here: importing Forge's domain would import this one back (its recipes' Holocron runtime).
    const JobRid = Foundations.Rid.generateSchema("forge", "job")

    // What a generation was loaded from: a dataset, at one version.
    export const Source = z.object({
        datasetRid: Dataset.Rid,
        sequence:   Dataset.Sequence,
    })
    export type  Source = z.infer<typeof Source>

    export const Schema = z.object({
        resourceRid: z.union([ObjectType.Rid, LinkType.Rid]),
        branch:      Foundations.Branch,
        generation:  z.number().int().positive(),
        status:      Status,
        lease:       Lease.nullable(),                  // the open one's only
        jobRid:      JobRid,                            // the job that opened it, and so built it
        source:      Source.nullable(),                 // set once it goes live
        openedAt:    z.coerce.date(),
        committedAt: z.coerce.date().nullable(),
        endedAt:     z.coerce.date().nullable(),        // retired or aborted
    })

    export type Meta = Pick<Generation, "generation" | "jobRid">



    // Opening hands out a lease: commit and abort must bring it back. A generation another open has replaced since (its
    // job given up on) is no longer this lease's, so a late commit or abort from it changes nothing (docs/design/
    // holocron.md §5). Its generation job's runner opens and finishes it, as the job's token.

    // The next generation's empty table, and a login that may only INSERT into it.
    export namespace Open {

        // Where the job's container reaches the index server, as whom, the one table it loads, and its lease.
        export const Response = z.object({
            lease:    Lease,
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
            lease:  Lease,
            source: Source,
        })
        export type  Request = z.infer<typeof Request>
    }

    // The open generation dropped, and its login: the job's own, given up on.
    export namespace Abort {

        export const Request = z.object({ lease: Lease })
        export type  Request = z.infer<typeof Request>
    }
}
export type Generation = z.infer<typeof Generation.Schema>
