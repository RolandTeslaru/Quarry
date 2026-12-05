import { SetMetadata } from '@nestjs/common';
import type { z } from 'zod';
import type { Stdio } from '@quarry/shared/domain';

// What a method answers or takes, read by StdioApp.
export const STDIO_ROUTE_METADATA = Symbol('quarry.stdio.route');

export interface StdioRoute {
    readonly kind:   'request' | 'event';
    readonly schema: z.ZodObject;
}

/** A process's event, as a domain defines it: `Stdio.Event.Base` with its own `event` literal and fields. */
type EventSchema = z.ZodObject<{
    type:  z.ZodLiteral<'event'>
    event: z.ZodLiteral<string>
}>;

/**
 * One concern of a process's stdio, as an Express middleware is one of a server's: the requests it answers
 * (`@StdioRequest`) and the events it takes (`@StdioEvent`), each by its schema. StdioApp starts it before the
 * process gets its stdin, and always finishes it once it has started, however the run ended: a middleware that opens
 * something closes it there.
 *
 *   class DatasetsOutputMiddleware extends StdioMiddleware {
 *       @StdioRequest(Catalog.DatasetsOutput.WriteUrl.Request)
 *       public async getWriteUrl(request): Promise<Stdio.Payload<Catalog.DatasetsOutput.WriteUrl.Response>> { … }
 *   }
 */
export abstract class StdioMiddleware {

    public async start(): Promise<void> {}

    /** Each line the process prints on stderr, as it's printed: its logs, its errors. */
    public stderr(_line: string): void {}

    public async finish(_result: StdioMiddleware.Result): Promise<void> {}
}

export namespace StdioMiddleware {

    /** How the run ended: the process exited, or the run broke (the stream, a middleware, the protocol). */
    export type Result = { exitCode: number } | { error: unknown };
}



/** Marks a middleware's method as the answer to a request: called with it parsed, its return written back. */
export function StdioRequest<S extends Stdio.Request.Schema>(schema: S) {
    return <M extends (request: z.infer<S>) => Promise<object>>(
        target:     StdioMiddleware,
        key:        string | symbol,
        descriptor: TypedPropertyDescriptor<M>,
    ): void => {
        SetMetadata(STDIO_ROUTE_METADATA, { kind: 'request', schema } satisfies StdioRoute)(target, key, descriptor);
    };
}



/** Marks a middleware's method as what an event does: called with it parsed. Nothing is written back. */
export function StdioEvent<S extends EventSchema>(schema: S) {
    return <M extends (event: z.infer<S>) => Promise<void>>(
        target:     StdioMiddleware,
        key:        string | symbol,
        descriptor: TypedPropertyDescriptor<M>,
    ): void => {
        SetMetadata(STDIO_ROUTE_METADATA, { kind: 'event', schema } satisfies StdioRoute)(target, key, descriptor);
    };
}
