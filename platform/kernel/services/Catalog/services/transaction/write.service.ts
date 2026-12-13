import { createReadStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import { Injectable } from '@nestjs/common';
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

        await this.repository.registerFile(principal, targetRid, transactionRid, filename, {
            key:    Catalog.getStorageKey(targetRid, transactionRid, filename),
            format: Storage.File.formatOf(filename),
            bytes,
        });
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

        const key       = Catalog.getStorageKey(targetRid, transactionRid, filename);
        const mimeType  = contentType ?? CONTENT_TYPES.get(format) ?? 'application/octet-stream';
        const { bytes } = await this.lake.upload(key, stream, mimeType);

        const file = {
            key,
            format,
            bytes,
        };

        await this.repository.registerFile(principal, targetRid, transactionRid, filename, file);

        return file;
    }
}
