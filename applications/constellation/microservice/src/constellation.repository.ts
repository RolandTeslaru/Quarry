import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Constellation, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireAffected } from '@quarry/platform-kernel/db/errors';
import { json } from '@quarry/platform-kernel/db/table';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { ConstellationDB } from './constellation.db';

import API = Constellation.API;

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
            .values({ rid: values.rid })
            .returning(['nodes', 'links', 'searches', 'edge_type'])
            .executeTakeFirstOrThrow();

        return ConstellationDB.toDomain(this.resource, row);
    }



    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal): Promise<Constellation.Meta[]> {

        const rows = await this.trx
            .selectFrom('constellation.constellation as constellation')
            .innerJoin('library.resource as resource', 'resource.rid', 'constellation.rid')
            .selectAll('resource')
            .where(isLive('resource.rid'))
            .orderBy('resource.name')
            .execute();

        return rows.map(ConstellationDB.toMeta);
    }



    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Constellation.Rid): Promise<Constellation | null> {

        const row = await this.trx
            .selectFrom('constellation.constellation as constellation')
            .innerJoin('library.resource as resource', 'resource.rid', 'constellation.rid')
            .selectAll('resource')
            .select(['constellation.nodes', 'constellation.links', 'constellation.searches', 'constellation.edge_type'])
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
        const { nodes, links, searches, edgeType } = request;

        const result = await this.trx
            .updateTable('constellation.constellation')
            .set({
                nodes:     json(nodes),
                links:     json(links),
                searches:  json(searches),
                edge_type: edgeType,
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
