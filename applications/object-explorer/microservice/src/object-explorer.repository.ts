import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { Foundations, ObjectExplorer, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { getContainsPattern } from '@quarry/platform-kernel/db/like';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { ObjectExplorerDB } from './object-explorer.db';

import API         = ObjectExplorer.API.Exploration;
import Exploration = ObjectExplorer.Exploration;
import Pagination  = Foundations.Pagination;

const SORTS = {
    name:      sql`lower(resource.name)`,
    updatedAt: sql`resource.updated_at`,
};

@Injectable()
export class ObjectExplorerRepository extends Repository<ObjectExplorerDB.Tables> {

    constructor(
        public readonly resources: ResourceRepository, // @EnsureResource's
        private readonly audit:    AuditRepository,
    ) {
        super();
    }



    @Transactional()
    @Repository.Operation()
    @EnsureResource('object-exploration')
    public async create(
        principal: Principal,
        values:    API.Create.Request & { rid: Exploration.Rid },
    ): Promise<Exploration> {

        await this.trx
            .insertInto('object_explorer.exploration')
            .values({ rid: values.rid })
            .execute();

        return ObjectExplorerDB.toDomain(this.resource);
    }



    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal, request: API.List.Request): Promise<API.List.Response> {

        const { query, sort, offset, limit } = request;

        let matches = this.trx
            .selectFrom('object_explorer.exploration as exploration')
            .innerJoin('library.resource as resource', 'resource.rid', 'exploration.rid')
            .selectAll('resource')
            .where(isLive('resource.rid'));

        if (query)
            matches = matches.where('resource.name', 'ilike', getContainsPattern(query));

        const rows = await matches
            .orderBy(SORTS[sort.by], sort.direction)
            .orderBy('resource.rid')
            .offset(offset)
            .limit(limit + 1)
            .execute();

        const { items, nextOffset } = Pagination.Offset.toPage(rows, request);

        return {
            explorations: items.map(ObjectExplorerDB.toDomain),
            nextOffset,
        };
    }



    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Exploration.Rid): Promise<Exploration | null> {

        const row = await this.trx
            .selectFrom('object_explorer.exploration as exploration')
            .innerJoin('library.resource as resource', 'resource.rid', 'exploration.rid')
            .selectAll('resource')
            .where('exploration.rid', '=', rid)
            .executeTakeFirst();

        if (!row)
            return null;

        return ObjectExplorerDB.toDomain(row);
    }



    @Transactional()
    @Repository.Operation({ accepts: ['user'] })
    public async open(
        principal:   Principal.User,
        rid:         Exploration.Rid,
        application: Platform.Application.Id,
    ): Promise<Exploration | null> {

        const exploration = await this.get(principal, rid);

        if (exploration) {
            await this.audit.recordOpen(principal, {
                rid,
                type: exploration.type,
                application,
            });
        }

        return exploration;
    }



    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async delete(principal: Principal.Service, @AllowTrashed() rid: Exploration.Rid): Promise<void> {
        await this.trx
            .deleteFrom('object_explorer.exploration')
            .where('rid', '=', rid)
            .execute();
    }
}
