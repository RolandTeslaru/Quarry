import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { Catalog, Foundations, Mediaset } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { json } from '@quarry/platform-kernel/db/table';
import { MediasetsDB } from '../../mediasets.db';

import Item        = Mediaset.Item;
import Transaction = Catalog.Transaction;



@Injectable()
export class ItemRepository extends Repository<MediasetsDB.Tables> {

    @Transactional()
    @Repository.Operation()
    public async insertMany(
        principal:      Principal,
        mediasetRid:    Mediaset.Rid,
        transactionRid: Transaction.Rid,
        items:          Pick<Item, 'logicalPath' | 'metadata'>[],
    ): Promise<MediasetsDB.Item.Row[]> {

        return this.trx
            .insertInto('mediasets.item')
            .values(items.map(item => ({
                rid:             Item.createRid(),
                mediaset_rid:    mediasetRid,
                transaction_rid: transactionRid,
                logical_path:    item.logicalPath,
                metadata:        json(item.metadata),
            })))
            .returningAll()
            .execute();
    }



    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Item.Rid): Promise<MediasetsDB.Item.Stored | null> {

        const [row] = await this.getManyByRid(principal, [rid]);

        return row ?? null;
    }



    @Transactional()
    @Repository.Operation()
    public async getManyByRid(principal: Principal, rids: Item.Rid[]): Promise<MediasetsDB.Item.Stored[]> {
        return this.select()
            .where('i.rid', 'in', rids)
            .where(isLive('i.mediaset_rid'))
            .execute();
    }



    @Transactional()
    @Repository.Operation()
    public async getMany(
        principal:   Principal,
        mediasetRid: Mediaset.Rid,
        files:       Catalog.Version.File[],
    ): Promise<Item[]> {

        const transactions = files.map(file => file.transactionRid);
        const paths        = files.map(file => file.logicalPath);

        const rows = await this.select()
            .where('i.mediaset_rid', '=', mediasetRid)
            .where(sql<boolean>`(i.transaction_rid, i.logical_path) in (
                select * from unnest(${transactions}::text[], ${paths}::text[])
            )`)
            .orderBy('i.logical_path')
            .execute();

        return rows.map(MediasetsDB.Item.toDomain);
    }



    @Transactional()
    @Repository.Operation()
    public async getHistory(
        principal:   Principal,
        mediasetRid: Mediaset.Rid,
        logicalPath: string,
    ): Promise<Item[]> {

        const rows = await this.select()
            .where('i.mediaset_rid', '=', mediasetRid)
            .where('t.branch', '=', Foundations.MAIN_BRANCH)
            .where('i.logical_path', '=', logicalPath)
            .orderBy('t.sequence', 'desc')
            .execute();

        return rows.map(MediasetsDB.Item.toDomain);
    }



    private select() {
        return this.trx
            .selectFrom('mediasets.item as i')
            .innerJoin('catalog.transaction_change as c', join => join
                .onRef('c.transaction_rid', '=', 'i.transaction_rid')
                .onRef('c.logical_path', '=', 'i.logical_path'))
            .innerJoin('catalog.transaction as t', 't.rid', 'i.transaction_rid')
            .selectAll('i')
            .select(['t.branch', 't.sequence', 'c.format', 'c.key', 'c.bytes'])
            .where('t.status', '=', 'committed')
            .where('c.op', '=', 'add');
    }
}
