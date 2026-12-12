import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { DataConnection, Dataset } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireAffected } from '@quarry/platform-kernel/db/errors';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { json } from '@quarry/platform-kernel/db/table';
import { DataConnectionDB } from '../../data-connection.db';

import Source = DataConnection.Source;
import Sync   = DataConnection.Sync;

@Injectable()
export class SyncRepository extends Repository<DataConnectionDB.Tables> {

    // Source and output dataset are top-level arguments, so @Repository.Operation checks both are live.
    @Transactional()
    @Repository.Operation()
    public async create(
        principal:        Principal,
        sourceRid:        Source.Rid,
        outputDatasetRid: Dataset.Rid,
        values: {
            rid:      Sync.Rid;
            name:     string;
            config:   Sync.Config;            // already validated against the integration's sync Config
            schedule: string | null;
        },
    ): Promise<DataConnectionDB.Sync.Row> {
        return this.trx
            .insertInto('data_connection.sync')
            .values({
                rid:                values.rid,
                source_rid:         sourceRid,
                name:               values.name,
                config:             json(values.config),
                output_dataset_rid: outputDatasetRid,
                schedule:           values.schedule,
                created_by:         Principal.actorOf(principal),
            })
            .returningAll()
            .executeTakeFirstOrThrow();
    }



    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Sync.Rid): Promise<DataConnectionDB.Sync.Row | null> {
        const row = await this.trx
            .selectFrom('data_connection.sync')
            .selectAll()
            .where('rid', '=', rid)
            .executeTakeFirst();

        return row ?? null;
    }



    @Transactional()
    @Repository.Operation()
    public async listForSource(principal: Principal, sourceRid: Source.Rid): Promise<DataConnectionDB.Sync.Row[]> {
        return this.trx
            .selectFrom('data_connection.sync')
            .selectAll()
            .where('source_rid', '=', sourceRid)
            .orderBy('name')
            .execute();
    }



    // Every enabled sync with a schedule: what the BullMQ job schedulers should mirror.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async listScheduled(principal: Principal.Service): Promise<Pick<DataConnectionDB.Sync.Row, 'rid' | 'schedule'>[]> {
        return this.trx
            .selectFrom('data_connection.sync')
            .select(['rid', 'schedule'])
            .where('enabled', '=', true)
            .where('schedule', 'is not', null)
            .execute();
    }



    // Write on its source (RLS); 404 if it isn't that source's.
    @Transactional()
    @Repository.Operation()
    public async delete(principal: Principal, sourceRid: Source.Rid, rid: Sync.Rid): Promise<void> {
        requireAffected(await this.trx
            .deleteFrom('data_connection.sync')
            .where('rid', '=', rid)
            .where('source_rid', '=', sourceRid)
            .executeTakeFirst());
    }
}
