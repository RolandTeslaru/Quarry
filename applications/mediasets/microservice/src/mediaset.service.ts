import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { fileTypeStream } from 'file-type';
import { Catalog, Foundations, Mediaset, type Platform, Storage } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { RequireUserPrincipal } from '@quarry/platform-kernel/auth/require-user-principal';
import type { IncomingFile } from '@quarry/platform-kernel/http/multipart';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { Audit } from '@quarry/platform-kernel/services/Audit/audit.decorator';
import { AuditService } from '@quarry/platform-kernel/services/Audit/audit.service';
import { CatalogService } from '@quarry/platform-kernel/services/Catalog/catalog.service';
import type { StagedFile, UploadSource } from '@quarry/platform-kernel/services/Catalog/services/transaction/write.service';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { Purges } from '@quarry/platform-kernel/services/Library/services/trash/purges.decorator';
import { MediasetRepository } from './mediaset.repository';
import { ItemService } from './services/item/item.service';
import { ThumbnailService } from './services/thumbnail/thumbnail.service';

import API         = Mediaset.API;
import Item        = Mediaset.Item;
import Transaction = Catalog.Transaction;

const SERVICE = Principal.SELF('mediasets.purge');



@Injectable()
export class MediasetService {

    public constructor(
        public readonly items:       ItemService,
        public readonly thumbnails:  ThumbnailService,
        public readonly audit:       AuditService, // @Audit's
        private readonly gatekeeper: GatekeeperService, // @SecurityGate's
        private readonly repository: MediasetRepository,
        private readonly catalog:    CatalogService,
        private readonly lake:       Lake,
    ) {}



    // ── Mediasets ───────────────────────────────────────────────────────────────────────────────────────────────────

    @Transactional()
    public async create(principal: Principal, request: API.Create.Request): Promise<Mediaset> {

        const mediaset = await this.repository.create(principal, {
            ...request,
            rid: Mediaset.createRid(),
        });

        await this.catalog.createHead(principal, mediaset.rid);

        return mediaset;
    }



    @Transactional()
    public async list(principal: Principal, request: API.List.Request): Promise<API.List.Response> {
        return this.repository.list(principal, request);
    }



    @Transactional()
    public async get(principal: Principal, rid: Mediaset.Rid): Promise<Mediaset> {

        const mediaset = await this.repository.get(principal, rid);

        if (!mediaset)
            throw new NotFoundException('Mediaset not found');

        return mediaset;
    }



    @RequireUserPrincipal('Only users open pages')
    @SecurityGate('read')
    @Transactional()
    public async open(
        principal:   Principal.User,
        rid:         Mediaset.Rid,
        application: Platform.Application.Id,
    ): Promise<API.Open.Response> {

        const mediaset = await this.repository.open(principal, rid, application);

        if (!mediaset)
            throw new NotFoundException('Mediaset not found');

        const version = await this.resolveVersion(principal, rid);

        return {
            mediaset,
            version,
        };
    }



    @Audit('read', (sequence?: Transaction.Sequence) => ({
        op:       'version',
        sequence: sequence ?? null,
    }))
    @SecurityGate('read')
    @Transactional()
    public async getVersion(
        principal: Principal,
        rid:       Mediaset.Rid,
        sequence?: Transaction.Sequence,
    ): Promise<Mediaset.Version> {
        return this.resolveVersion(principal, rid, sequence);
    }



    @SecurityGate('read')
    @Transactional()
    public async getHistory(
        principal: Principal,
        rid:       Mediaset.Rid,
        offset:    number,
        limit:     number,
    ): Promise<Transaction.HistoryEntry[]> {
        return this.catalog.transactions.getHistory(principal, rid, Foundations.MAIN_BRANCH, offset, limit);
    }



    private async resolveVersion(
        principal: Principal,
        rid:       Mediaset.Rid,
        sequence?: Transaction.Sequence,
    ): Promise<Mediaset.Version> {

        const version = await this.catalog.transactions.getVersionFiles(principal, rid, Foundations.MAIN_BRANCH, sequence);
        const items   = await this.items.getMany(principal, rid, version.files);

        return {
            branch:   version.branch,
            sequence: version.sequence,
            items,
        };
    }



    // ── Uploads ─────────────────────────────────────────────────────────────────────────────────────────────────────

    @SecurityGate('write')
    public async upload(
        principal: Principal.User,
        rid:       Mediaset.Rid,
        files:     AsyncIterable<IncomingFile>,
        mode:      API.Upload.Fields['mode'] = 'update',
    ): Promise<Item[]> {

        const mediaset    = await this.get(principal, rid);
        const transaction = await this.catalog.transactions.open(principal, rid, mode, { type: 'user-upload' });

        try {
            const sources = detectFiles(files, mediaset.primaryFormat);
            const staged  = await this.catalog.transactions.write.stage(principal, rid, transaction.rid, sources);

            return await this.commitUpload(principal, rid, transaction.rid, staged);
        }
        catch (error) {
            await this.catalog.transactions.abort(principal, rid, transaction.rid);
            throw error;
        }
    }



    // Publish the file changes, branch head and immutable item references in one PostgreSQL transaction.
    @Transactional()
    private async commitUpload(
        principal:      Principal,
        rid:            Mediaset.Rid,
        transactionRid: Transaction.Rid,
        files:          StagedFile[],
    ): Promise<Item[]> {

        await this.catalog.transactions.write.registerFiles(principal, rid, transactionRid, files);

        const committed = await this.catalog.transactions.commit(principal, rid, transactionRid);

        return this.items.createMany(principal, committed, files);
    }



    // ── Purge ───────────────────────────────────────────────────────────────────────────────────────────────────────

    @Purges('mediaset')
    private async purge(rid: Mediaset.Rid): Promise<void> {
        await this.lake.deletePrefix(Catalog.getStorageRoot(rid));
        await this.deleteMetadata(rid);
    }



    @Transactional()
    private async deleteMetadata(rid: Mediaset.Rid): Promise<void> {
        await this.catalog.deleteHeads(SERVICE, rid);
        await this.repository.delete(SERVICE, rid);
    }
}



async function* detectFiles(
    files:         AsyncIterable<IncomingFile>,
    primaryFormat: Mediaset['primaryFormat'],
): AsyncGenerator<UploadSource> {

    for await (const { filename, stream } of files) {
        const detected = await fileTypeStream(Readable.toWeb(stream));
        const source   = Readable.fromWeb(detected as ReadableStream<Uint8Array>);

        if (primaryFormat && detected.fileType?.ext !== primaryFormat) {
            source.resume();
            throw new BadRequestException(`${filename} is not a ${primaryFormat} file`);
        }

        yield {
            filename,
            stream:      source,
            format:      detected.fileType?.ext ?? Storage.File.formatOf(filename),
            contentType: detected.fileType?.mime ?? 'application/octet-stream',
        };
    }
}
