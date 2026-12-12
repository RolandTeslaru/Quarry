import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Dataset, Foundations, Library, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { CatalogDB } from '../../catalog.db';

@Injectable()
export class DatasetRepository extends Repository<CatalogDB.Tables> {

    constructor(
        public readonly resources: ResourceRepository,  // @EnsureResource's
        private readonly audit:    AuditRepository,
    ) {
        super();
    }



    // With its branch `main`.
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
            .insertInto('catalog.dataset')
            .values({ rid: values.rid })
            .returningAll()
            .executeTakeFirstOrThrow();

        await this.trx
            .insertInto('catalog.branch')
            .values({
                dataset_rid: values.rid,
                name:        Foundations.MAIN_BRANCH,
            })
            .execute();

        return CatalogDB.Dataset.toDomain(dataset, this.resource, Dataset.Sequence.parse(0));  // nothing committed yet
    }



    // Live only.
    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Dataset.Rid): Promise<Dataset | null> {
        const row = await this.trx
            .selectFrom('catalog.dataset as d')
            .innerJoin('library.resource as r', 'r.rid', 'd.rid')
            .innerJoin('catalog.branch as b', (join) => join
                .onRef('b.dataset_rid', '=', 'd.rid')
                .on('b.name', '=', Foundations.MAIN_BRANCH))
            .selectAll('r')
            .select('b.last_sequence')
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

        return CatalogDB.Dataset.toDomain(dataset, resource, last_sequence);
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
            .selectFrom('catalog.dataset as d')
            .innerJoin('library.resource as r', 'r.rid', 'd.rid')
            .innerJoin('catalog.branch as b', (join) => join
                .onRef('b.dataset_rid', '=', 'd.rid')
                .on('b.name', '=', Foundations.MAIN_BRANCH))
            .selectAll('r')
            .select(['d.rid as dataset_rid', 'b.last_sequence'])
            .where(isLive('r.rid'))
            .orderBy('r.name')
            .execute();

        return rows.map(({ dataset_rid, last_sequence, ...resource }) => {
            const dataset = {
                rid:  dataset_rid,
                type: 'dataset' as const,
            };

            return CatalogDB.Dataset.toDomain(dataset, resource, last_sequence);
        });
    }



    // Its branches, transactions and file changes cascade. Gone already is fine: a purge may run twice.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async delete(principal: Principal.Service, @AllowTrashed() rid: Dataset.Rid): Promise<void> {
        await this.trx
            .deleteFrom('catalog.dataset')
            .where('rid', '=', rid)
            .execute();
    }
}
