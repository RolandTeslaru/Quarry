import * as path from 'node:path';
import type { Readable } from 'node:stream';
import { BadRequestException } from '@nestjs/common';
import { Catalog, type Dataset, Storage } from '@quarry/shared/domain';
import { identifier } from '@quarry/integrations/core/duckdb';

import TabularSchema = Catalog.TabularSchema;

// What reading a dataset's files (CatalogService) and writing them (TransactionService) both need.


// A file as it arrives in a multipart request: read once, as a stream.
export interface IncomingFile {
    readonly filename: string;
    readonly stream:   Readable;
}



// The file's name, if its extension is one we read; else a 400, with the upload drained.
export function requireFormat(file: IncomingFile): string {

    const filename = path.basename(file.filename ?? '').replace(/[^\w.\- ()]/g, '_');

    if (!filename || !Storage.File.formatOf(filename)) {
        file.stream.resume();       // or the client keeps sending into a closed request

        throw new BadRequestException('Upload a .csv, .parquet or .json (.jsonl, .ndjson) file');
    }

    return filename;
}


export function assertSameFormat(view: Dataset.View, schema: TabularSchema): void {

    if (view.files.some((file) => file.format !== schema.reader.format)) {
        const message = `The dataset's files are ${view.files[0]!.format}; the schema's reader must be too`;

        throw new BadRequestException(message);
    }
}


export function getColumnList(schema: TabularSchema): string {
    return schema.columns.map((column) => identifier(column.name)).join(', ');
}


export function getReason(error: unknown): string {

    if (error instanceof Error)
        return error.message;

    return String(error);
}
