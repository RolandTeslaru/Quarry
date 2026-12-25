import { Injectable, NotFoundException } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { Dataset, Foundations, Library, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { AllowTrashed, Repository, isLive, liveResources } from '@quarry/platform-kernel/db/transactional';
import { getContainsPattern } from '@quarry/platform-kernel/db/like';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { DatasetsDB } from './datasets.db';

import Pagination = Foundations.Pagination;

const SORTS = {
    name:      sql`lower(r.name)`,
    updatedAt: sql`r.updated_at`,
};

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
    public async list(principal: Principal, request: Dataset.API.List.Request): Promise<Dataset.API.List.Response> {

        const { query, sort, offset, limit } = request;

        // Each table checks the caller's access row by row, so the others are joined to one page only.
        let resources = this.trx
            .selectFrom('library.resource as r')
            .selectAll('r')
            .where('r.type', '=', 'dataset')
            .where(isLive('r.rid'))
            .orderBy(SORTS[sort.by], sort.direction)
            .orderBy('r.rid')
            .offset(offset)
            .limit(limit + 1);

        if (query)
            resources = resources.where('r.name', 'ilike', getContainsPattern(query));

        const rows = await this.trx
            .selectFrom(resources.as('r'))
            .innerJoin('datasets.dataset as d', 'd.rid', 'r.rid')
            .innerJoin('catalog.head as h', (join) => join
                .onRef('h.target_rid', '=', 'd.rid')
                .on('h.branch', '=', Foundations.MAIN_BRANCH))
            .selectAll('r')
            .select(['d.rid as dataset_rid', 'h.last_sequence'])
            .orderBy(SORTS[sort.by], sort.direction)
            .orderBy('r.rid')
            .execute();

        const { items, nextOffset } = Pagination.Offset.toPage(rows, request);

        const datasets = items.map(({ dataset_rid, last_sequence, ...resource }) => {
            const dataset = {
                rid:  dataset_rid,
                type: 'dataset' as const,
            };

            return DatasetsDB.Dataset.toDomain(dataset, resource, last_sequence);
        });

        return {
            datasets,
            nextOffset,
        };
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



    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async delete(principal: Principal.Service, @AllowTrashed() rid: Dataset.Rid): Promise<void> {
        await this.trx
            .deleteFrom('datasets.dataset')
            .where('rid', '=', rid)
            .execute();
    }
}
