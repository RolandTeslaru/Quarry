import { z } from "zod"
import { Storage } from "../Storage"
import { Foundations } from "../Foundations"
import { User } from "../Identity/User"
import { Resource } from "../Library/Resource"


// One change to a resource’s files, committed as its next version or aborted.
// Only committed ones are ever read. A writer in another process leases its transactions and renews them while it
// works: if it dies, they lapse.
export namespace Transaction {

    // Not a library resource: Gatekeeper never sees one.
    export type  Rid = Foundations.Rid<"catalog", "transaction">
    export const Rid = Foundations.Rid.generateSchema("catalog", "transaction")
    export const createRid = () => Foundations.Rid.create("catalog", "transaction")

    // Sequence zero is the empty head. Only a commit advances it.
    export const Sequence = z.number().int().nonnegative().brand("Transaction.Sequence")
    export type  Sequence = z.infer<typeof Sequence>

    export const Type = z.enum(["snapshot", "append", "update", "delete"])
    export type  Type = z.infer<typeof Type>

    export const Status = z.enum(["open", "committed", "aborted"])
    export type  Status = z.infer<typeof Status>

    // How long a lease lasts after it was opened or last renewed.
    export const LEASE_MS = 60_000



    // Only the owning domain interprets the state an incremental writer commits.
    export const Incremental = z.record(z.string(), z.unknown())
    export type  Incremental = z.infer<typeof Incremental>



    // ─── Provenance ─────────────────────────────────────────────────────────
    // What made a version. A job's comes from its token, never from a request.
    export namespace Provenance {

        // Generated here: importing Forge's domain would pull its whole graph in.
        const BuildRid = Foundations.Rid.generateSchema("forge", "build")
        const JobRid   = Foundations.Rid.generateSchema("forge", "job")

        // A build's job, through its runtime
        export const ForgeJob = z.object({
            type:     z.literal("forge-job"),
            buildRid: BuildRid,
            jobRid:   JobRid,
        })

        // A batch has no single filename. Its paths live on the file changes.
        export const UserUpload = z.object({
            type:     z.literal("user-upload"),
            filename: z.string().optional(),
        })

        // A person changing the schema: no files
        export const UserSchemaEdit = z.object({
            type: z.literal("user-schema-edit"),
        })

        // A person through the transactions API
        export const UserApi = z.object({
            type: z.literal("user-api"),
        })

        export const Schema = z.discriminatedUnion("type", [
            ForgeJob,
            UserUpload,
            UserSchemaEdit,
            UserApi,
        ])
    }
    export type Provenance = z.infer<typeof Provenance.Schema>



    export namespace Opening {

        export const Schema = z.object({
            targetRid:   Resource.Rid,
            type:        Type,
            incremental: Incremental.optional(),
        })
    }
    export type Opening<Target extends Resource.Rid = Resource.Rid> = z.infer<typeof Opening.Schema> & {
        targetRid: Target
    }



    // ─── Transaction ────────────────────────────────────────────────────────
    const Base = z.object({
        targetRid:   Resource.Rid,
        type:        Type,
        incremental: Incremental.nullable(),
        rid:         Rid,
        branch:      Foundations.Branch,
        provenance:  Provenance.Schema,
        startedBy:   User.Rid.nullable(),
        startedAt:   z.coerce.date(),
        expiresAt:   z.coerce.date().nullable(),          // leased: dead after this unless renewed
        finishedAt:  z.coerce.date().nullable(),
    })

    // A sequence is set when it commits: an open or aborted transaction has none, a committed one always has one.
    const Uncommitted = Base.extend({
        status:   z.enum(["open", "aborted"]),
        sequence: z.null(),
    })

    export const Committed = Base.extend({
        status:   z.literal("committed"),
        sequence: Sequence,
    })
    export type Committed = z.infer<typeof Committed>

    export const Schema = z.union([Uncommitted, Committed])

    export interface Pending<Target extends Resource.Rid = Resource.Rid> {
        readonly transaction: Transaction<Target>
        readonly files:       Storage.File[]
    }

    export interface Address {
        readonly targetRid: Resource.Rid
        readonly rid:       Rid
    }

    export interface HistoryEntry {
        readonly transaction: Transaction
        readonly addedFiles:  number
        readonly addedBytes:  number
    }



    // ─── FileChange ─────────────────────────────────────────────────────────
    // An instruction, not a file: add a stored file at a logical path, or remove a path from the version.
    export namespace FileChange {

        export const Op = z.enum(["add", "remove"])
        export type  Op = z.infer<typeof Op>

        // The file's name within the resource.
        export const LogicalPath = z.string().min(1)

        export const Add = Storage.File.Schema.and(z.object({
            op:          z.literal("add"),
            logicalPath: LogicalPath,
        }))

        export const Remove = z.object({
            op:          z.literal("remove"),
            logicalPath: LogicalPath,
        })

        export const Schema = z.union([Add, Remove])
    }
    export type FileChange = z.infer<typeof FileChange.Schema>
}
export type Transaction<Target extends Resource.Rid = Resource.Rid> = z.infer<typeof Transaction.Schema> & {
    targetRid: Target
}
