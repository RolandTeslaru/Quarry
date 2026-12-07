import { z } from "zod"
import { Storage } from "../Storage"
import { Foundations } from "../Foundations"
import { User } from "../Identity/User"
import { Dataset } from "../Dataset/Dataset"


// One change to a dataset's files: opened, given files, then committed as the dataset's next version, or aborted.
// Only committed ones are ever read. A writer in another process leases its transactions and renews them while it
// works: if it dies, they lapse.
export namespace Transaction {

    // Not a library resource: Gatekeeper never sees one.
    export type  Rid = Foundations.Rid<"catalog", "transaction">
    export const Rid = Foundations.Rid.generateSchema("catalog", "transaction")
    export const createRid = () => Foundations.Rid.create("catalog", "transaction")

    // Its place in its branch's commit order: 1, 2, … as transactions commit. Version n of the dataset is the one
    // transaction n leaves it at; 0 = nothing committed yet.
    export const Sequence = z.number().int().nonnegative().brand("Transaction.Sequence")
    export type  Sequence = z.infer<typeof Sequence>

    export const Type = z.enum(["snapshot", "append", "update", "delete"])
    export type  Type = z.infer<typeof Type>

    export const Status = z.enum(["open", "committed", "aborted"])
    export type  Status = z.infer<typeof Status>

    // How long a lease lasts after it was opened or last renewed.
    export const LEASE_MS = 60_000



    // ─── Incremental ────────────────────────────────────────────────────────
    // How far an incremental writer got: its cursor, where the next run continues from. A snapshot starts a base,
    // naming the column it reads by; the appends after it continue that base, each with its cursor. Cursors are set
    // when they commit, so a failed run leaves the cursor where it was.
    export namespace Incremental {

        // A snapshot that starts a base: the column, and how far its full copy got.
        export const Snapshot = z.object({
            column: z.string().min(1),
            cursor: z.string().nullable(),      // that column's last value, opaque to Catalog
        })
        export type  Snapshot = z.infer<typeof Snapshot>

        // An append continuing its base: how far it got. Its column is its base's.
        export const Append = z.object({
            cursor: z.string().nullable(),
        })
        export type  Append = z.infer<typeof Append>
    }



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

        // A file a person uploaded
        export const UserUpload = z.object({
            type:     z.literal("user-upload"),
            filename: z.string(),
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



    // ─── Opening ────────────────────────────────────────────────────────────
    // What opening one takes. Its provenance is the opener's, not the request's.
    export namespace Opening {

        export const Snapshot = z.object({
            type:              z.literal("snapshot"),
            incrementalColumn: z.string().min(1).optional(),     // set: it starts an incremental base, read by this column
        })

        export const Append = z.object({
            type: z.literal("append"),
        })

        export const Update = z.object({
            type: z.literal("update"),
        })

        export const Delete = z.object({
            type: z.literal("delete"),
        })

        export const Schema = z.discriminatedUnion("type", [
            Snapshot,
            Append,
            Update,
            Delete,
        ])
    }
    export type Opening = z.infer<typeof Opening.Schema>



    // ─── Transaction ────────────────────────────────────────────────────────
    const Base = z.object({
        rid:        Rid,
        datasetRid: Dataset.Rid,
        branch:     Foundations.Branch,
        provenance: Provenance.Schema,
        startedBy:  User.Rid.nullable(),
        startedAt:  z.coerce.date(),
        expiresAt:  z.coerce.date().nullable(),          // leased: dead after this unless renewed
        finishedAt: z.coerce.date().nullable(),
    })

    // A sequence is set when it commits: an open or aborted transaction has none, a committed one always has one.
    const Uncommitted = Base.extend({ status: z.enum(["open", "aborted"]), sequence: z.null() })
    const Committed   = Base.extend({ status: z.literal("committed"),       sequence: Sequence })

    // Each type of transaction, on one of the two.
    const getTypes = <S extends typeof Uncommitted | typeof Committed>(base: S) => z.discriminatedUnion("type", [
        base.extend({ type: z.literal("snapshot"), incremental: Incremental.Snapshot.nullable() }),   // null: not an incremental base
        base.extend({ type: z.literal("append"),   incremental: Incremental.Append.nullable() }),     // null: no cursor
        base.extend({ type: z.literal("update") }),
        base.extend({ type: z.literal("delete") }),
    ])

    export const Schema = z.union([getTypes(Uncommitted), getTypes(Committed)])



    // ─── FileChange ─────────────────────────────────────────────────────────
    // An instruction, not a file: add a stored file at a logical path, or remove a path from the view.
    export namespace FileChange {

        export const Op = z.enum(["add", "remove"])
        export type  Op = z.infer<typeof Op>

        // The file's name within the dataset.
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
export type Transaction = z.infer<typeof Transaction.Schema>
