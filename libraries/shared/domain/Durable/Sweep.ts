import { z } from "zod"
import { Sweep } from "../Foundations/Sweep"

/** The platform's sweeps over the outbox, run in the server (`@Sweep`). See docs/design/durable-queues.md. */
export namespace DurableSweep {

    /** Every minute: every durable queue's unsent and stale messages, sent again. */
    export namespace Outbox {
        export const Result = z.object({ relayed: z.number().int() })
        export type  Result = z.infer<typeof Result>

        export const Definition = Sweep.define({
            service: "durable",
            name:    "outbox",
            result:  Result,
            every:   60_000,
        })
    }
}
