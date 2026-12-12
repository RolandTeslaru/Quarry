import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Dataset, Foundations, Library, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { DatasetsDB } from './datasets.db';

@Injectable()
export class DatasetRepository extends Repository<DatasetsDB.Tables> {

    public constructor(
        public readonly resources: ResourceRepository,  // @EnsureResource's
        private readonly audit:    AuditRepository,
    ) {
        super();
    }



    @Transactional()
    @Repository.Operation()
    @EnsureResource('dataset')
    public async create(principal: Principal, values: {
        rid:         Dataset.Rid;
        name:        string;
        description: string | null;
        parentRid:   Library.Resource.Rid;
    }): Promise<Dataset> {
        const dataset = await this.trx
            .insertInto('datasets.dataset')
            .values({ rid: values.rid })
            .returningAll()
            .executeTakeFirstOrThrow();

        return DatasetsDB.Dataset.toDomain(dataset, this.resource, Dataset.Sequence.parse(0));
    }



    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Dataset.Rid): Promise<Dataset | null> {

        const row = await this.trx
            .selectFrom('datasets.dataset as d')
            .innerJoin('library.resource as r', 'r.rid', 'd.rid')
            .innerJoin('catalog.head as h', (join) => join
                .onRef('h.target_rid', '=', 'd.rid')
                .on('h.branch', '=', Foundations.MAIN_BRANCH))
            .selectAll('r')
            .select('h.last_sequence')
            .where('d.rid', '=', rid)
            .where('r.trashed_at', 'is', null)
            .executeTakeFirst();

        if (!row)
            return null;

        const { last_sequence, ...resource } = row;

        const dataset = {
            rid,
            type: 'dataset' as const,
        };

        return DatasetsDB.Dataset.toDomain(dataset, resource, last_sequence);
    }



    // It and the audit `open` in one transaction: never read unrecorded. Null: not there, or not theirs to see.
    @Transactional()
    @Repository.Operation({ accepts: ['user'] })
    public async open(
        principal:   Principal.User,
        rid:         Dataset.Rid,
        application: Platform.Application.Id,
    ): Promise<Dataset | null> {

        const dataset = await this.get(principal, rid);              // joins this transaction

        if (!dataset)
            return null;

        await this.audit.recordOpen(principal, { rid, type: 'dataset', application });   // joins this transaction

        return dataset;
    }



    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal): Promise<Dataset[]> {

        const rows = await this.trx
            .selectFrom('datasets.dataset as d')
            .innerJoin('library.resource as r', 'r.rid', 'd.rid')
            .innerJoin('catalog.head as h', (join) => join
                .onRef('h.target_rid', '=', 'd.rid')
                .on('h.branch', '=', Foundations.MAIN_BRANCH))
            .selectAll('r')
            .select(['d.rid as dataset_rid', 'h.last_sequence'])
            .where(isLive('r.rid'))
            .orderBy('r.name')
            .execute();

        return rows.map(({ dataset_rid, last_sequence, ...resource }) => {
            const dataset = {
                rid:  dataset_rid,
                type: 'dataset' as const,
            };

            return DatasetsDB.Dataset.toDomain(dataset, resource, last_sequence);
        });
    }



    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async delete(principal: Principal.Service, @AllowTrashed() rid: Dataset.Rid): Promise<void> {
        await this.trx
            .deleteFrom('datasets.dataset')
            .where('rid', '=', rid)
            .execute();
    }
}
