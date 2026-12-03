import type { Writable } from 'node:stream';
import { MetadataScanner, Reflector } from '@nestjs/core';
import { z } from 'zod';
import { Stdio } from '@quarry/shared/domain';
import { STDIO_ROUTE_METADATA, type StdioMiddleware, type StdioRoute } from './stdio-middleware';

/** A running process's stdio: a Kubes job's exec stream. */
export interface StdioStream {
    readonly stdin:  Writable;
    readonly lines:  AsyncIterable<string>;
    readonly stderr: AsyncIterable<string>;
    readonly exited: Promise<number>;
    close(): void;
}

type Handler = (message: unknown) => Promise<object | void>;

/** What a process may send: it asks (a request), or tells (an event). */
const Message = z.discriminatedUnion('type', [Stdio.Request.Base, Stdio.Event.Base]);


/**
 * A process's stdio served through middlewares, as Express serves HTTP: each request the process sends goes to the
 * middleware that answers its pattern, and its answer back on stdin with the request's id; each event to the one
 * that takes it. A message none of them handles breaks the run. Anything else for the process — its handoff — is
 * written to it as one line.
 *
 *   const app = new StdioApp(stream, [catalog.createDatasetsOutputMiddleware(principal, outputs, openings)]);
 *
 *   app.write(handoff);
 *
 *   const exitCode = await app.listen();
 */
export class StdioApp {

    private readonly requests: Record<string, Handler> = {};

    private readonly events: Record<string, Handler> = {};

    /** Its stderr, read from the start: each line to every middleware, until the process's stderr ends. */
    private readonly stderrRead: Promise<void>;

    constructor(
        private readonly stream:      StdioStream,
        private readonly middlewares: StdioMiddleware[],
    ) {
        const scanner   = new MetadataScanner();
        const reflector = new Reflector();

        for (const middleware of middlewares) {
            const methods = middleware as unknown as Record<string, (message: unknown) => Promise<object | void>>;

            for (const name of scanner.getAllMethodNames(Object.getPrototypeOf(middleware))) {
                const route = reflector.get<StdioRoute | undefined>(STDIO_ROUTE_METADATA, methods[name]);

                if (!route)
                    continue;

                const handler: Handler = (message) => methods[name].call(middleware, route.schema.parse(message));

                if (route.kind === 'request')
                    this.requests[route.schema.shape.pattern.value] = handler;
                else
                    this.events[route.schema.shape.event.value] = handler;
            }
        }

        this.stderrRead = (async () => {
            for await (const line of stream.stderr)
                for (const middleware of middlewares)
                    middleware.stderr(line);
        })();
    }



    // One line on the process's stdin.
    public write(message: object): void {
        this.stream.stdin.write(`${JSON.stringify(message)}\n`);
    }



    // The middlewares started, then each message the process sends handled until it exits: what it sent before they
    // started waits in the stream. Every middleware that started is finished with how it ended; a broken run throws
    // after.
    public async listen(): Promise<number> {

        const { stream } = this;

        const started: StdioMiddleware[] = [];

        let result: StdioMiddleware.Result;

        try {
            for (const middleware of this.middlewares) {
                await middleware.start();
                started.push(middleware);
            }

            for await (const line of stream.lines) {
                const raw     = JSON.parse(line);
                const message = Message.parse(raw);

                if (message.type === 'event') {
                    await this.getHandler(this.events, message.event)(raw);
                    continue;
                }

                const payload = await this.getHandler(this.requests, message.pattern)(raw);

                this.write({ ...payload, type: 'response', id: message.id });
            }

            stream.stdin.end();

            result = { exitCode: await stream.exited };
        }
        catch (error) {
            stream.close();

            result = { error };
        }

        // Its last lines in before anything is finished: what it printed is part of how it ended.
        await this.stderrRead;

        for (const middleware of started)
            await middleware.finish(result);

        if ('error' in result)
            throw result.error;

        return result.exitCode;
    }



    private getHandler(handlers: Record<string, Handler>, name: string): Handler {

        if (!(name in handlers))
            throw new Error(`No middleware handles ${name}`);

        return handlers[name];
    }
}
