import { Injectable } from '@nestjs/common';
import { Constellation, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { isLive } from '@quarry/platform-kernel/db/liveness';
import { AllowTrashed, Repository, Transactional } from '@quarry/platform-kernel/db/repository';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { ConstellationDB } from './constellation.db';

import API = Constellation.API;

@Injectable()
export class ConstellationRepository extends Repository(ConstellationDB.database) {

    constructor(
        public readonly resources: ResourceRepository, // @EnsureResource's
        private readonly audit:    AuditRepository,
    ) {
        super();
    }



    @Transactional()
    @EnsureResource('constellation')
    public async create(
        principal: Principal,
        values:    API.Create.Request & { rid: Constellation.Rid },
    ): Promise<Constellation> {

        await this.trx
            .insertInto('constellation.constellation')
            .values({ rid: values.rid })
            .execute();

        return ConstellationDB.toDomain(this.resource);
    }



    @Transactional()
    public async list(principal: Principal): Promise<Constellation[]> {

        const rows = await this.trx
            .selectFrom('constellation.constellation as constellation')
            .innerJoin('library.resource as resource', 'resource.rid', 'constellation.rid')
            .selectAll('resource')
            .where(isLive('resource.rid'))
            .orderBy('resource.name')
            .execute();

        return rows.map(ConstellationDB.toDomain);
    }



    @Transactional()
    public async get(principal: Principal, rid: Constellation.Rid): Promise<Constellation | null> {

        const row = await this.trx
            .selectFrom('constellation.constellation as constellation')
            .innerJoin('library.resource as resource', 'resource.rid', 'constellation.rid')
            .selectAll('resource')
            .where('constellation.rid', '=', rid)
            .executeTakeFirst();

        if (!row)
            return null;

        return ConstellationDB.toDomain(row);
    }



    @Transactional('user')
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



    @Transactional('service')
    public async delete(principal: Principal.Service, @AllowTrashed() rid: Constellation.Rid): Promise<void> {
        await this.trx
            .deleteFrom('constellation.constellation')
            .where('rid', '=', rid)
            .execute();
    }
}
