import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { ObjectExplorer, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { ObjectExplorerDB } from './object-explorer.db';

import API         = ObjectExplorer.API.Exploration;
import Exploration = ObjectExplorer.Exploration;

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
    public async list(principal: Principal): Promise<Exploration[]> {

        const rows = await this.trx
            .selectFrom('object_explorer.exploration as exploration')
            .innerJoin('library.resource as resource', 'resource.rid', 'exploration.rid')
            .selectAll('resource')
            .where(isLive('resource.rid'))
            .orderBy('resource.name')
            .execute();

        return rows.map(ObjectExplorerDB.toDomain);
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
