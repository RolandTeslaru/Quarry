import { z } from "zod"
import { Foundations } from "../Foundations"

/**
 * One machine that runs environs, through a driver (Docker first), as Kubernetes' nodes do: its process registers
 * where it's reached when it starts; the service calls it to create, start, stop and exec into them.
 */
export namespace Node {

    /** A RID, but not a library resource. */
    export type  Rid = Foundations.Rid<"os-environment", "node">
    export const Rid = Foundations.Rid.generateSchema("os-environment", "node")
    export const createRid = () => Foundations.Rid.create("os-environment", "node")

    export const Schema = z.object({
        rid:          Rid,
        name:         z.string().min(1),                 // the machine's, unique: registering again under it updates the row
        url:          z.url(),                           // where the service reaches it
        registeredAt: z.coerce.date(),
        lastSeenAt:   z.coerce.date().nullable(),        // its last heartbeat, null until the first: Ready if recent, Lost if not
    })

    /** Seen within about four heartbeats (one every 10 s): Ready. Longer: Lost. */
    export const READY_WITHIN_MS = 40_000

    export const isReady = (node: Pick<Node, "lastSeenAt">, now = new Date()): boolean =>
        node.lastSeenAt !== null && now.getTime() - node.lastSeenAt.getTime() < READY_WITHIN_MS
}
export type Node = z.infer<typeof Node.Schema>
