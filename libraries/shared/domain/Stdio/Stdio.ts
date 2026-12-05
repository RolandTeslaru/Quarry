import { z } from "zod"

/**
 * Messages over a process's stdin and stdout, one JSON line each: how the server and a process in a Kubes job talk
 * (StdioApp, its middlewares). A domain's requests, responses and events extend these envelopes with their own fields
 * (Catalog.DatasetsOutput); a domain's fields never use the envelope's names.
 */
export namespace Stdio {

    /** A message without its envelope: what a handler returns. */
    export type Payload<M> = M extends unknown ? Omit<M, "type" | "id" | "pattern"> : never

    /** A call: answered with one response, with the same `id`. */
    export namespace Request {

        export const Base = z.object({
            type:    z.literal("request"),
            id:      z.number().int(),
            pattern: z.string(),
        })
        export type  Base = z.infer<typeof Base>

        /** A domain's request: `Base` with its own `pattern` literal and fields. */
        export type Schema = z.ZodObject<{
            type:    z.ZodLiteral<"request">
            id:      z.ZodNumber
            pattern: z.ZodLiteral<string>
        }>
    }

    export namespace Response {

        export const Base = z.object({
            type: z.literal("response"),
            id:   z.number().int(),
        })
        export type  Base = z.infer<typeof Base>
    }

    /** What a process says on its own. Nothing answers. */
    export namespace Event {

        export const Base = z.object({
            type:  z.literal("event"),
            event: z.string(),
        })
        export type  Base = z.infer<typeof Base>
    }
}
