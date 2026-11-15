import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Dataset } from "../../Dataset/Dataset"
import { Transaction as TransactionD } from "../Transaction"

/**
 * Leased transactions, for a writer in another process — a job's runtime, with its scoped token. Each call takes
 * one transaction per dataset and does all of them or none. Needs write on each dataset.
 */
export namespace Transaction {

    /** Each dataset's transaction, by dataset. */
    const Transactions = z.record(Dataset.Rid, TransactionD.Rid)

    /** Opens one on each dataset, leased for `LEASE_MS`. A dataset already being written is a 409; a lapsed one is aborted first. */
    export namespace Open {
        export const Request = z.object({ openings: z.record(Dataset.Rid, TransactionD.Opening.Schema) })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({ transactions: TransactionD.Schema.array() })
        export type  Response = z.infer<typeof Response>
    }

    /** Renews their leases. A 409 once one has lapsed or finished: it can't be revived. */
    export namespace Heartbeat {
        export const Request = z.object({ transactions: Transactions })
        export type  Request = z.infer<typeof Request>
    }

    /** Commits them, each with the schema staged on it and, if incremental, how far it got. */
    export namespace Commit {
        export const Request = z.object({
            transactions:      Transactions,
            incrementalStates: TransactionD.Incremental.States.default({}),
        })
        export type  Request = z.infer<typeof Request>
    }

    /** Aborts the open ones; finished ones are skipped, so it's safe to repeat. */
    export namespace Abort {
        export const Request = z.object({ transactions: Transactions })
        export type  Request = z.infer<typeof Request>
    }

    /** How far each dataset's incremental writer got: its newest committed mark since its newest snapshot. Needs read. */
    export namespace GetIncrementalStates {
        export const Request = z.object({ datasetRids: Dataset.Rid.array() })
        export type  Request = z.infer<typeof Request>

        export const Response = z.object({ states: TransactionD.Incremental.States })
        export type  Response = z.infer<typeof Response>
    }

    export async function open(api: AxiosInstance, req: Open.Request): Promise<Open.Response> {
        const { data } = await api.post("/api/catalog/transactions/open", req)
        return Open.Response.parse(data)
    }

    export async function heartbeat(api: AxiosInstance, req: Heartbeat.Request): Promise<void> {
        await api.post("/api/catalog/transactions/heartbeat", req)
    }

    export async function commit(api: AxiosInstance, req: z.input<typeof Commit.Request>): Promise<void> {
        await api.post("/api/catalog/transactions/commit", req)
    }

    export async function abort(api: AxiosInstance, req: Abort.Request): Promise<void> {
        await api.post("/api/catalog/transactions/abort", req)
    }

    export async function getIncrementalStates(api: AxiosInstance, req: GetIncrementalStates.Request): Promise<GetIncrementalStates.Response> {
        const { data } = await api.post("/api/catalog/transactions/incremental-states", req)
        return GetIncrementalStates.Response.parse(data)
    }
}
