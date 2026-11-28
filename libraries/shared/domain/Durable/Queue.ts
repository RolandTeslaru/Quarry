import { z } from "zod"
import type { AxiosInstance } from "axios"
import { Queue } from "../Foundations/Queue"

/**
 * A queue whose messages can't be lost: each is added to the platform's outbox
 * (durable.outbox) in the same transaction as the change that calls for it,
 * relayed to Redis, and kept until the work is taken — acked. The outbox sweep
 * (Durable.Sweep.Outbox) sends again what wasn't. Declared beside the plain queue it relays to; the runtime is
 * the server's. docs/design/durable-queues.md.
 */
export namespace DurableQueue {

    /** Sent this long without an ack: sent again (free if it's still waiting — the same job id). */
    export const DEFAULT_STALE_SENT_MINUTES = 2

    /** A message sent this often is logged: its ack is probably missing. */
    export const SUSPICIOUS_SENDS = 10

    export interface Definition<Q extends Queue.Definition = Queue.Definition> {
        /** The plain queue's — one durable queue per queue. */
        readonly name:             Q["name"]
        readonly queue:            Q
        readonly staleSentMinutes: number
    }

    export const define = <Q extends Queue.Definition>(options: { queue: Q; staleSentMinutes?: number }): Definition<Q> => ({
        name:             options.queue.name,
        queue:            options.queue,
        staleSentMinutes: options.staleSentMinutes ?? DEFAULT_STALE_SENT_MINUTES,
    })

    /** Server endpoints for workers (`/api/internal/durable-queues/…`, service token). */
    export namespace API {

        /** For consumers with no take step of their own (events): the work is done, stop sending it. */
        export namespace Ack {
            export const Request = z.object({ jobId: z.string().min(1) })
            export type  Request = z.infer<typeof Request>
        }

        export async function ack(api: AxiosInstance, name: Queue.Name, req: Ack.Request): Promise<void> {
            await api.post(`/api/internal/durable-queues/${name}/ack`, req)
        }
    }
}
