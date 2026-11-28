import { z } from "zod"
import { Queue } from "./Queue"

/**
 * A queue whose jobs are ticks: every `every` milliseconds one is added, and the server's method marked
 * `@Sweep(definition)` runs, one at a time. A sweep takes no input, since every tick does the same thing, and its
 * result is what that run did. Declared in its domain as `<Domain>.Sweep.<Name>`, and named
 * `<service>.sweep.<name>`. See docs/design/jobs.md.
 */
export namespace Sweep {

    /**
     * A queue name, the one shape ordinary queues can't take: `<service>.sweep.<name>`, kebab-case. Branded as a
     * queue's, since it is one: producers and workers take it as any other.
     */
    export const Name = z.string()
        .regex(/^[a-z][a-z0-9-]*\.sweep\.[a-z][a-z0-9-]*$/, "Sweep names are <service>.sweep.<name>, kebab-case")
        .brand("Foundations.Queue.Name")

    export const Job = z.object({})

    // A sweep's last runs, kept for looking back at what each did.
    const DEFAULT_OPTIONS: Queue.Options = { removeOnComplete: 50, removeOnFail: 50 }

    export interface Definition<R extends z.ZodType = z.ZodType> extends Queue.Definition<typeof Job, R> {
        readonly every: number                          // milliseconds between ticks
    }

    /** Declares `<service>.sweep.<name>`. Throws at module load on a malformed one. */
    export const define = <R extends z.ZodType>(definition: {
        service:  string
        name:     string
        result:   R
        every:    number
        options?: Queue.Options
    }): Definition<R> => ({
        name:    Name.parse(`${definition.service}.sweep.${definition.name}`),
        job:     Job,
        result:  definition.result,
        options: definition.options ?? DEFAULT_OPTIONS,
        every:   definition.every,
    })

    export type ResultOf<S extends Definition> = z.output<S["result"]>
}
