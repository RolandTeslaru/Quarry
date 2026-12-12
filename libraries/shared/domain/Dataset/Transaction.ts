import { z } from "zod"
import { Transaction as CatalogTransaction } from "../Catalog/Transaction"
import { Dataset } from "./Dataset"

export namespace Transaction {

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



    // ─── Opening ────────────────────────────────────────────────────────────
    // What opening one takes. Its provenance is the opener's, not the request's.
    export namespace Opening {

        const Base = z.object({
            datasetRid: Dataset.Rid,
        })

        export const Snapshot = Base.extend({
            type:              z.literal("snapshot"),
            incrementalColumn: z.string().min(1).optional(),     // set: it starts an incremental base, read by this column
        })

        export const Append = Base.extend({
            type: z.literal("append"),
        })

        export const Update = Base.extend({
            type: z.literal("update"),
        })

        export const Delete = Base.extend({
            type: z.literal("delete"),
        })

        export const Schema = z.discriminatedUnion("type", [
            Snapshot,
            Append,
            Update,
            Delete,
        ])



        export function toCatalog(opening: Opening): CatalogTransaction.Opening {

            const target: CatalogTransaction.Opening = {
                targetRid: opening.datasetRid,
                type:      opening.type,
            }

            if (opening.type === "snapshot" && opening.incrementalColumn) {
                target.incremental = {
                    column: opening.incrementalColumn,
                    cursor: null,
                }
            }

            return target
        }
    }
    export type Opening = z.infer<typeof Opening.Schema>



    // Dataset APIs and durable events retain their datasetRid contract.
    export const Schema = CatalogTransaction.generateSchema({ datasetRid: Dataset.Rid }).and(
        z.discriminatedUnion("type", [
            z.object({ type: z.literal("snapshot"), incremental: Incremental.Snapshot.nullable() }),
            z.object({ type: z.literal("append"),   incremental: Incremental.Append.nullable() }),
            z.object({ type: z.literal("update") }),
            z.object({ type: z.literal("delete") }),
        ]),
    )



    export function fromCatalog(transaction: CatalogTransaction): Transaction {

        const { targetRid, ...details } = transaction

        return Schema.parse({
            ...details,
            datasetRid: targetRid,
        })
    }
}
export type Transaction = z.infer<typeof Transaction.Schema>
