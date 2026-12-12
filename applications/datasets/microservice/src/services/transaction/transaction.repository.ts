import { Injectable, NotFoundException } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { type Catalog, type Dataset, Foundations, type Storage } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository, liveResources } from '@quarry/platform-kernel/db/transactional';
import type { DatasetsDB } from '../../datasets.db';



@Injectable()
export class TransactionRepository extends Repository<DatasetsDB.Tables> {

    @Transactional()
    @Repository.Operation()
    public async getOtherFormat(
        principal:      Principal,
        transactionRid: Catalog.Transaction.Rid,
        format:         Storage.File.Format,
    ): Promise<Storage.File.Format | null> {

        const other = await this.trx
            .selectFrom('catalog.transaction_change')
            .select('format')
            .where('transaction_rid', '=', transactionRid)
            .where('op', '=', 'add')
            .where('format', '!=', format)
            .limit(1)
            .executeTakeFirst();

        return other?.format ?? null;
    }



    // A snapshot starts a new base even if it has no cursor. Only later appends can advance it.
    @Transactional()
    @Repository.Operation()
    public async getIncrementalCursors(
        principal: Principal,
        columns:   Record<Dataset.Rid, string>,
        branch:    Foundations.Branch,
    ): Promise<Record<Dataset.Rid, string | null>> {

        const rids = Foundations.getKeys(columns);
        const live = await liveResources(this.trx, rids);

        if (rids.some(rid => !live.has(rid)))
            throw new NotFoundException('Not found');

        const { rows } = await sql<{
            rid:    Dataset.Rid;
            cursor: string | null;
        }>`
            select requested.key as rid,
                   case when base.incremental->>'column' = requested.value
                        then coalesce(latest.incremental, base.incremental)->>'cursor'
                   end as cursor
              from jsonb_each_text(${JSON.stringify(columns)}::jsonb) requested
              left join lateral (
                  select sequence, incremental
                    from catalog.transaction
                   where target_rid = requested.key and branch = ${branch}
                     and status = 'committed' and type = 'snapshot'
                   order by sequence desc limit 1
              ) base on true
              left join lateral (
                  select incremental
                    from catalog.transaction
                   where target_rid = requested.key and branch = ${branch}
                     and status = 'committed' and type = 'append'
                     and sequence > base.sequence and incremental is not null
                   order by sequence desc limit 1
              ) latest on true
        `.execute(this.trx);

        return Object.fromEntries(rows.map(row => [row.rid, row.cursor]));
    }
}
