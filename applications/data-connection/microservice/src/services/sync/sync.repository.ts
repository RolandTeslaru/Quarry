import { Injectable } from '@nestjs/common';
import { DataConnection, Dataset } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository, Transactional } from '@quarry/platform-kernel/db/repository';
import { json } from '@quarry/platform-kernel/db/table';
import { DataConnectionDB } from '../../data-connection.db';

import Source = DataConnection.Source;
import Sync   = DataConnection.Sync;

/** data_connection.sync. */
@Injectable()
export class SyncRepository extends Repository(DataConnectionDB.database) {
    /** Source and output dataset are top-level, so @Transactional checks both are live. */
    @Transactional()
    async create(principal: Principal, sourceRid: Source.Rid, outputDatasetRid: Dataset.Rid, values: {
        rid:      Sync.Rid;
        name:     string;
        config:   Sync.Config;            // already validated against the integration's sync Config
        schedule: string | null;
    }): Promise<DataConnectionDB.Sync.Row> {
        return this.trx
            .insertInto('data_connection.sync')
            .values({
                rid:               values.rid,
                source_rid:        sourceRid,
                name:              values.name,
                config:            json(values.config),
                output_dataset_rid: outputDatasetRid,
                schedule:          values.schedule,
                created_by:        Principal.actorOf(principal),
            })
            .returningAll()
            .executeTakeFirstOrThrow();
    }

    @Transactional()
    async get(principal: Principal, rid: Sync.Rid): Promise<DataConnectionDB.Sync.Row | null> {
        const row = await this.trx
            .selectFrom('data_connection.sync')
            .selectAll()
            .where('rid', '=', rid)
            .executeTakeFirst();

        return row ?? null;
    }

    @Transactional()
    async listForSource(principal: Principal, sourceRid: Source.Rid): Promise<DataConnectionDB.Sync.Row[]> {
        return this.trx
            .selectFrom('data_connection.sync')
            .selectAll()
            .where('source_rid', '=', sourceRid)
            .orderBy('name')
            .execute();
    }

    /** Every enabled sync with a schedule — what the BullMQ job schedulers should mirror. */
    @Transactional('service')
    async listScheduled(principal: Principal.Service): Promise<Pick<DataConnectionDB.Sync.Row, 'rid' | 'schedule'>[]> {
        return this.trx
            .selectFrom('data_connection.sync')
            .select(['rid', 'schedule'])
            .where('enabled', '=', true)
            .where('schedule', 'is not', null)
            .execute();
    }
}
