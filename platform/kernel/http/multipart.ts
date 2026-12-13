import { on } from 'node:events';
import type { Readable } from 'node:stream';
import { BadRequestException } from '@nestjs/common';
import busboy from 'busboy';
import type { Request } from 'express';
import type { z } from 'zod';
import { ZodPipe } from './zod.pipe';



export interface IncomingFile {
    readonly filename: string;
    readonly stream:   Readable;
}



export async function readUpload<T extends z.ZodType>(request: Request, Fields: T) {

    const { fields, first } = await startUpload(request, Fields, 1);

    return {
        fields,
        file: first,
    };
}



// Consume the complete multipart message before publishing a batch. A truncated final part must fail the upload.
export async function readUploads<T extends z.ZodType>(request: Request, Fields: T) {

    const { fields, first, rest } = await startUpload(request, Fields);

    async function* files() {
        yield first;
        yield* rest;
    }

    return {
        fields,
        files: files(),
    };
}



async function startUpload<T extends z.ZodType>(request: Request, Fields: T, limit?: number) {

    let parser: busboy.Busboy;

    try {
        parser = busboy({
            headers: request.headers,
            limits:  { files: limit },
        });
    }
    catch {
        throw new BadRequestException('Expected multipart/form-data');
    }

    const raw: Record<string, string> = {};

    parser.on('field', (name, value) => {
        raw[name] = value;
    });

    // A later part can fail before the caller finishes reading the previous one.
    parser.on('file', (_, stream) => {
        stream.once('error', error => parser.destroy(error));
    });

    request.once('error', error => parser.destroy(error));

    const rest = incomingFiles(parser);
    const next = rest.next();

    request.pipe(parser);

    const first = await next;

    if (first.done)
        throw new BadRequestException('No file: send it as the form field "file", after the other fields');

    try {
        return {
            fields: new ZodPipe(Fields).transform(raw),
            first:  first.value,
            rest,
        };
    }
    catch (error) {
        request.unpipe(parser);
        request.resume();
        throw error;
    }
}



async function* incomingFiles(parser: busboy.Busboy): AsyncGenerator<IncomingFile> {

    try {
        const parts = on(parser, 'file', { close: ['close'] }) as AsyncIterable<Parameters<busboy.BusboyEvents['file']>>;

        for await (const [name, stream, info] of parts) {
            if (name !== 'file') {
                stream.resume();
                continue;
            }

            yield {
                filename: info.filename,
                stream,
            };
        }
    }
    catch {
        throw new BadRequestException('Malformed upload');
    }
}
