import { createReadStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import { ConflictException, Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { literal } from '@quarry/integrations/core/duckdb';
import { Catalog, Library, Storage } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { DuckDb } from '@quarry/platform-kernel/infra/duckdb';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { TransactionRepository } from './transaction.repository';
import { Write } from './write.decorator';

import Transaction = Catalog.Transaction;
import Resource    = Library.Resource;

const CONTENT_TYPES = new Map<string, string>([
    ['parquet', 'application/vnd.apache.parquet'],
    ['csv',     'text/csv'],
    ['json',    'application/json'],
]);



export interface UploadSource {
    readonly filename:     string;
    readonly format:       Storage.File.Format;
    readonly stream:       Readable;
    readonly contentType?: string;
}



export interface StagedFile extends Catalog.Version.File {
    readonly contentType: string;
}



@Injectable()
export class WriteService {

    public constructor(
        private readonly gatekeeper: GatekeeperService, // @SecurityGate's
        private readonly repository: TransactionRepository,
        private readonly lake:       Lake,
        private readonly duckdb:     DuckDb,
    ) {}



    @Write()
    public async fromJson(
        principal:      Principal,
        targetRid:      Resource.Rid,
        transactionRid: Transaction.Rid,
        filename:       string,
        values:         unknown[],
    ): Promise<void> {

        const lines = values.map(value => JSON.stringify(value)).join('\n');

        await this.upload(principal, targetRid, transactionRid, filename, 'json', Readable.from([lines]));
    }



    // DuckDB infers one struct for all objects, so a missing key becomes null.
    @Write()
    public async fromJsonToParquet(
        principal:      Principal,
        targetRid:      Resource.Rid,
        transactionRid: Transaction.Rid,
        filename:       string,
        values:         unknown[],
    ): Promise<void> {

        const json = path.join(os.tmpdir(), `${transactionRid}-${filename}.jsonl`);
        const file = path.join(os.tmpdir(), `${transactionRid}-${filename}`);

        try {
            const lines = values.map(value => JSON.stringify(value)).join('\n');
            const query = `COPY (SELECT * FROM read_json(${literal(json)}, format = 'newline_delimited')) `
                        + `TO ${literal(file)} (FORMAT parquet)`;

            await fs.writeFile(json, lines);
            await this.duckdb.with(connection => connection.run(query));

            await this.upload(principal, targetRid, transactionRid, filename, 'parquet', createReadStream(file));
        }
        finally {
            await fs.rm(json, { force: true });
            await fs.rm(file, { force: true });
        }
    }



    @Write()
    public async fromStream(
        principal:      Principal,
        targetRid:      Resource.Rid,
        transactionRid: Transaction.Rid,
        filename:       string,
        format:         Storage.File.Format,
        stream:         Readable,
        contentType?:   string,
    ): Promise<Storage.File> {
        return this.upload(principal, targetRid, transactionRid, filename, format, stream, contentType);
    }



    // Stage bytes outside PostgreSQL. The caller registers the entire set in its commit transaction.
    @Write()
    public async stage(
        principal:      Principal,
        targetRid:      Resource.Rid,
        transactionRid: Transaction.Rid,
        sources:        AsyncIterable<UploadSource>,
    ): Promise<StagedFile[]> {

        const names = new Set<string>();
        const files: StagedFile[] = [];

        for await (const source of sources) {
            if (names.has(source.filename))
                throw new ConflictException(`Multiple files named ${source.filename} in this upload`);

            names.add(source.filename);
            files.push(await this.store(targetRid, transactionRid, source));
        }

        return files;
    }



    @Transactional()
    public async registerFiles(
        principal:      Principal,
        targetRid:      Resource.Rid,
        transactionRid: Transaction.Rid,
        files:          Catalog.Version.File[],
    ): Promise<void> {
        await this.repository.registerFiles(principal, targetRid, transactionRid, files);
    }



    @SecurityGate('write')
    @Write()
    public async getSignedWriteUrl(
        principal:      Principal,
        targetRid:      Resource.Rid,
        transactionRid: Transaction.Rid,
        filename:       string,
    ): Promise<string> {

        const key = Catalog.getStorageKey(targetRid, transactionRid, filename);

        return this.lake.presignPut(key);
    }



    @Transactional()
    public async registerFile(
        principal:      Principal,
        targetRid:      Resource.Rid,
        transactionRid: Transaction.Rid,
        filename:       string,
        bytes:          number,
    ): Promise<void> {

        await this.registerFiles(principal, targetRid, transactionRid, [{
            transactionRid,
            logicalPath: filename,
            key:         Catalog.getStorageKey(targetRid, transactionRid, filename),
            format:      Storage.File.formatOf(filename),
            bytes,
        }]);
    }



    private async upload(
        principal:      Principal,
        targetRid:      Resource.Rid,
        transactionRid: Transaction.Rid,
        filename:       string,
        format:         Storage.File.Format,
        stream:         Readable,
        contentType?:   string,
    ): Promise<Storage.File> {

        const file = await this.store(targetRid, transactionRid, {
            filename,
            format,
            stream,
            contentType,
        });

        await this.registerFiles(principal, targetRid, transactionRid, [file]);

        return file;
    }



    private async store(
        targetRid:      Resource.Rid,
        transactionRid: Transaction.Rid,
        source:         UploadSource,
    ): Promise<StagedFile> {

        const { filename, format, stream } = source;
        const key         = Catalog.getStorageKey(targetRid, transactionRid, filename);
        const contentType = source.contentType ?? CONTENT_TYPES.get(format) ?? 'application/octet-stream';

        const { bytes } = await this.lake.upload(key, stream, contentType);

        return {
            transactionRid,
            logicalPath: filename,
            key,
            format,
            bytes,
            contentType,
        };
    }
}
