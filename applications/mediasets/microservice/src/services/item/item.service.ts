import { Injectable, NotFoundException } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Catalog, Mediaset, Storage } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { AuditService } from '@quarry/platform-kernel/services/Audit/audit.service';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { MediasetsDB } from '../../mediasets.db';
import { ItemRepository } from './item.repository';

import Item = Mediaset.Item;



@Injectable()
export class ItemService {

    public constructor(
        private readonly repository: ItemRepository,
        private readonly lake:       Lake,
        private readonly audit:      AuditService,
        private readonly gatekeeper: GatekeeperService, // @SecurityGate's
    ) {}



    @Transactional()
    public async create(
        principal:      Principal,
        transactionRid: Catalog.Transaction.Rid,
        logicalPath:    string,
        metadata:       Item.Metadata,
    ): Promise<Item> {

        const rid = await this.repository.insert(principal, transactionRid, logicalPath, metadata);

        return this.get(principal, rid);
    }



    @Transactional()
    public async get(principal: Principal, rid: Item.Rid): Promise<Item> {

        const { item } = await this.getFile(principal, rid);

        return item;
    }



    @Transactional()
    public async getMany(
        principal:   Principal,
        mediasetRid: Mediaset.Rid,
        files:       Catalog.Version.File[],
    ): Promise<Item[]> {
        return this.repository.getMany(principal, mediasetRid, files);
    }



    @SecurityGate('read')
    @Transactional()
    public async getHistory(principal: Principal, mediasetRid: Mediaset.Rid, logicalPath: string): Promise<Item[]> {
        return this.repository.getHistory(principal, mediasetRid, logicalPath);
    }



    @Transactional()
    public async getFile(principal: Principal, rid: Item.Rid) {

        const row = await this.repository.get(principal, rid);

        if (!row)
            throw new NotFoundException('Media item not found');

        return {
            item: MediasetsDB.Item.toDomain(row),
            key:  Storage.File.Key.parse(row.key),
        };
    }



    public async download(principal: Principal, rid: Item.Rid) {

        const { item, key } = await this.getFile(principal, rid);
        const stream        = await this.lake.download(key);

        await this.audit.record(principal, {
            resourceRid: item.mediasetRid,
            action:      'download',
            detail:      { itemRid: rid },
        });

        return {
            item,
            stream,
        };
    }
}
