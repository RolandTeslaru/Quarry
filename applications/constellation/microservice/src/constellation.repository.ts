import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { Constellation, Foundations, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireAffected } from '@quarry/platform-kernel/db/errors';
import { getContainsPattern } from '@quarry/platform-kernel/db/like';
import { json } from '@quarry/platform-kernel/db/table';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { ConstellationDB } from './constellation.db';

import API        = Constellation.API;
import Pagination = Foundations.Pagination;

const SORTS = {
    name:      sql`lower(resource.name)`,
    updatedAt: sql`resource.updated_at`,
};

@Injectable()
export class ConstellationRepository extends Repository<ConstellationDB.Tables> {

    public constructor(
        public readonly resources: ResourceRepository, // @EnsureResource's
        private readonly audit:    AuditRepository,
    ) {
        super();
    }



    @Transactional()
    @Repository.Operation()
    @EnsureResource('constellation')
    public async create(
        principal: Principal,
        values:    API.Create.Request & { rid: Constellation.Rid },
    ): Promise<Constellation> {

        const row = await this.trx
            .insertInto('constellation.constellation')
            .values({
                rid:        values.rid,
                appearance: json(Constellation.Appearance.DEFAULT),
            })
            .returning(['nodes', 'links', 'searches', 'appearance'])
            .executeTakeFirstOrThrow();

        return ConstellationDB.toDomain(this.resource, row);
    }



    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal, request: API.List.Request): Promise<API.List.Response> {

        const { query, sort, offset, limit } = request;

        let matches = this.trx
            .selectFrom('constellation.constellation as constellation')
            .innerJoin('library.resource as resource', 'resource.rid', 'constellation.rid')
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

        const constellations = rows.map(ConstellationDB.toMeta);

        return Pagination.Offset.toPage(constellations, request);
    }



    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Constellation.Rid): Promise<Constellation | null> {

        const row = await this.trx
            .selectFrom('constellation.constellation as constellation')
            .innerJoin('library.resource as resource', 'resource.rid', 'constellation.rid')
            .selectAll('resource')
            .select(['constellation.nodes', 'constellation.links', 'constellation.searches', 'constellation.appearance'])
            .where('constellation.rid', '=', rid)
            .executeTakeFirst();

        if (!row)
            return null;

        return ConstellationDB.toDomain(row, row);
    }



    @Transactional()
    @Repository.Operation({ accepts: ['user'] })
    public async open(
        principal:   Principal.User,
        rid:         Constellation.Rid,
        application: Platform.Application.Id,
    ): Promise<Constellation | null> {

        const constellation = await this.get(principal, rid);

        if (constellation) {
            await this.audit.recordOpen(principal, {
                rid,
                type: constellation.type,
                application,
            });
        }

        return constellation;
    }



    @Transactional()
    @Repository.Operation()
    public async save(principal: Principal, rid: Constellation.Rid, request: API.Save.Request): Promise<void> {
        const { nodes, links, searches, appearance } = request;

        const result = await this.trx
            .updateTable('constellation.constellation')
            .set({
                nodes:      json(nodes),
                links:      json(links),
                searches:   json(searches),
                appearance: json(appearance),
            })
            .where('rid', '=', rid)
            .executeTakeFirst();

        requireAffected(result);
    }



    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async delete(principal: Principal.Service, @AllowTrashed() rid: Constellation.Rid): Promise<void> {
        await this.trx
            .deleteFrom('constellation.constellation')
            .where('rid', '=', rid)
            .execute();
    }
}
