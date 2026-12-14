import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Catalog, Dataset, Foundations } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository, liveResources } from '@quarry/platform-kernel/db/transactional';
import { json } from '@quarry/platform-kernel/db/table';
import { DatasetsDB } from '../../datasets.db';

import TabularSchema = Dataset.TabularSchema;
import Transaction   = Catalog.Transaction;
import View          = Dataset.View;

// A view one commit brings: computed before it commits, inserted at its version with the commit.
export interface NewView {
    readonly transaction: Transaction<Dataset.Rid>;
    readonly schema:      TabularSchema | null;
}

// Datasets' views: "from transaction n on, read it with this schema". Only ever added: the newest at or before a
// version is the acting view there.
@Injectable()
export class ViewRepository extends Repository<DatasetsDB.Tables> {

    @Transactional()
    @Repository.Operation()
    public async insertMany(principal: Principal, views: View[]): Promise<void> {

        if (views.length === 0)
            return;

        const rows = views.map((view) => ({
            rid:             view.rid,
            dataset_rid:     view.datasetRid,
            branch:          view.branch,
            transaction_rid: view.transactionRid,
            sequence:        view.sequence,
            schema:          view.schema ? json(view.schema) : null,
            origin:          view.origin,
            set_by:          view.setBy,
            set_at:          view.setAt,
        }));

        await this.trx
            .insertInto('datasets.view')
            .values(rows)
            .execute();
    }



    // Each dataset's acting view at its branch's head: its newest. Null with none yet, for a trashed dataset, or
    // where RLS hides them. Datasets are a list here, so their liveness is checked here.
    @Transactional()
    @Repository.Operation()
    public async getActingViewMany(
        principal:   Principal,
        datasetRids: Dataset.Rid[],
        branch:      Foundations.Branch,
    ): Promise<Record<Dataset.Rid, View | null>> {

        const views: Record<Dataset.Rid, View | null> = {};

        for (const datasetRid of datasetRids)
            views[datasetRid] = null;

        const live = [...await liveResources(this.trx, datasetRids)] as Dataset.Rid[];

        if (live.length === 0)
            return views;

        // Two views at one version: the later one.
        const rows = await this.trx
            .selectFrom('datasets.view')
            .selectAll()
            .distinctOn('dataset_rid')
            .where('dataset_rid', 'in', live)
            .where('branch', '=', branch)
            .orderBy('dataset_rid')
            .orderBy('sequence', 'desc')
            .orderBy('set_at', 'desc')
            .execute();

        for (const row of rows)
            views[row.dataset_rid] = DatasetsDB.View.toDomain(row);

        return views;
    }



    // Every view holding from a version in `from`…`to`, newest first: replaced ones too.
    @Transactional()
    @Repository.Operation()
    public async listBetween(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        branch:     Foundations.Branch,
        from:       Dataset.Sequence,
        to:         Dataset.Sequence,
    ): Promise<View[]> {

        const rows = await this.trx
            .selectFrom('datasets.view')
            .selectAll()
            .where('dataset_rid', '=', datasetRid)
            .where('branch', '=', branch)
            .where('sequence', '>=', from)
            .where('sequence', '<=', to)
            .orderBy('sequence', 'desc')
            .orderBy('set_at', 'desc')
            .execute();

        return rows.map(DatasetsDB.View.toDomain);
    }



    // The acting view at one version: the newest at or before it.
    @Transactional()
    @Repository.Operation()
    public async getActingView(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        branch:     Foundations.Branch,
        sequence:   Dataset.Sequence,
    ): Promise<View | null> {

        const row = await this.trx
            .selectFrom('datasets.view')
            .selectAll()
            .where('dataset_rid', '=', datasetRid)
            .where('branch', '=', branch)
            .where('sequence', '<=', sequence)
            .orderBy('sequence', 'desc')
            .orderBy('set_at', 'desc')
            .limit(1)
            .executeTakeFirst();

        return row ? DatasetsDB.View.toDomain(row) : null;
    }
}
