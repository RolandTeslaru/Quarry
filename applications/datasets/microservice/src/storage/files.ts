import * as path from 'node:path';
import type { Readable } from 'node:stream';
import { BadRequestException } from '@nestjs/common';
import { Dataset, Storage } from '@quarry/shared/domain';
import { identifier } from '@quarry/integrations/core/duckdb';

import TabularSchema = Dataset.TabularSchema;


// A file as it arrives in a multipart request: read once, as a stream.
export interface IncomingFile {
    readonly filename: string;
    readonly stream:   Readable;
}



// The file's name, if its extension is one we read; else a 400, with the upload drained.
export function requireFormat(file: IncomingFile): {
    filename: string;
    format:   Storage.File.Format;
} {

    const filename = path.basename(file.filename ?? '').replace(/[^\w.\- ()]/g, '_');
    const format   = Storage.File.formatOf(filename);

    if (!filename || !format) {
        file.stream.resume();       // or the client keeps sending into a closed request

        throw new BadRequestException('Upload a .csv, .parquet or .json (.jsonl, .ndjson) file');
    }

    return {
        filename,
        format,
    };
}


export function getColumnList(schema: TabularSchema): string {
    return schema.columns.map((column) => identifier(column.name)).join(', ');
}


export function getReason(error: unknown): string {

    if (error instanceof Error)
        return error.message;

    return String(error);
}
