import { z } from "zod"
import { Foundations } from "../Foundations"
import { Node } from "./Node"
import { Image } from "./Image"

/**
 * One container run for a service, of one of two kinds. Stable: created once on a node, stopped when idle and started
 * again without being rebuilt, its filesystem kept there; its owner finds it by key (`postgres:1`, a connector type and
 * its template's version). Ephemeral: pushed onto the queue, run once by whichever node or worker takes it, gone when
 * it exits. Only stable environs are built: the table holds no kind yet.
 */
export namespace Environ {

    /** A RID, but not a library resource. */
    export type  Rid = Foundations.Rid<"os-environment", "environ">
    export const Rid = Foundations.Rid.generateSchema("os-environment", "environ")
    export const createRid = () => Foundations.Rid.create("os-environment", "environ")

    /** The service that keeps it: the reason of its `Principal.SELF` (`data-connection`). */
    export const Owner = z.string().regex(/^[a-z][a-z0-9-]*$/, "kebab-case service")
    export type  Owner = z.infer<typeof Owner>

    export const Compute = z.object({
        cpuCores: z.number().positive(),
        memoryGb: z.number().positive(),
    })
    export type Compute = z.infer<typeof Compute>

    const Base = z.object({
        rid:       Rid,
        owner:     Owner,
        image:     Image.Schema,
        compute:   Compute,
        createdAt: z.coerce.date(),
    })

    export namespace Stable {

        /** What the owner finds it by, unique among its environs. */
        export const Key = z.string().min(1).max(200)
        export type  Key = z.infer<typeof Key>

        /**
         * `creating`: its node is pulling the image, starting it and running its setup · `running` · `stopped` (idle):
         * its filesystem kept, starting it again rebuilds nothing · `failed`: creating it failed, with the reason.
         */
        export const State = z.enum(["creating", "running", "stopped", "failed"])
        export type  State = z.infer<typeof State>

        export const Schema = Base.extend({
            kind:         z.literal("stable"),
            key:          Key,
            idleMinutes:  z.number().int().positive(),   // stopped after this long without an exec
            nodeRid:      Node.Rid,                      // placed once, at creation: its filesystem lives there
            state:        State,
            failure:      z.object({ message: z.string() }).nullable(),
            lastActiveAt: z.coerce.date(),
        })
    }
    export type Stable = z.infer<typeof Stable.Schema>

    export namespace Ephemeral {

        /** `queued` until a node or worker takes it · `running` · `exited`. */
        export const State = z.enum(["queued", "running", "exited"])
        export type  State = z.infer<typeof State>

        export const Schema = Base.extend({
            kind:    z.literal("ephemeral"),
            nodeRid: Node.Rid.nullable(),                // the node that took it; null while queued, or run by a worker
            state:   State,
        })
    }
    export type Ephemeral = z.infer<typeof Ephemeral.Schema>

    export const Schema = z.discriminatedUnion("kind", [Stable.Schema, Ephemeral.Schema])
}
export type Environ = z.infer<typeof Environ.Schema>
