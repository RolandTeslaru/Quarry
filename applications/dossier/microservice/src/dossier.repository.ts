import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Dossier, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { json } from '@quarry/platform-kernel/db/table';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { DossierDB } from './dossier.db';

import API = Dossier.API;

@Injectable()
export class DossierRepository extends Repository<DossierDB.Tables> {

    public constructor(
        public readonly resources: ResourceRepository, // @EnsureResource's
        private readonly audit:    AuditRepository,
    ) {
        super();
    }



    @Transactional()
    @Repository.Operation()
    @EnsureResource('dossier')
    public async create(
        principal: Principal,
        values:    API.Create.Request & { rid: Dossier.Rid },
    ): Promise<Dossier> {

        const row = await this.trx
            .insertInto('dossier.dossier')
            .values({ rid: values.rid })
            .returning('content')
            .executeTakeFirstOrThrow();

        return DossierDB.toDomain(this.resource, row.content);
    }



    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal): Promise<Dossier.Meta[]> {

        const rows = await this.trx
            .selectFrom('dossier.dossier as dossier')
            .innerJoin('library.resource as resource', 'resource.rid', 'dossier.rid')
            .selectAll('resource')
            .where(isLive('resource.rid'))
            .orderBy('resource.name')
            .execute();

        return rows.map(DossierDB.toMeta);
    }



    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Dossier.Rid): Promise<Dossier | null> {

        const row = await this.trx
            .selectFrom('dossier.dossier as dossier')
            .innerJoin('library.resource as resource', 'resource.rid', 'dossier.rid')
            .selectAll('resource')
            .select('dossier.content')
            .where('dossier.rid', '=', rid)
            .executeTakeFirst();

        if (!row)
            return null;

        return DossierDB.toDomain(row, row.content);
    }



    @Transactional()
    @Repository.Operation({ accepts: ['user'] })
    public async open(
        principal:   Principal.User,
        rid:         Dossier.Rid,
        application: Platform.Application.Id,
    ): Promise<Dossier | null> {

        const dossier = await this.get(principal, rid);

        if (dossier) {
            await this.audit.recordOpen(principal, {
                rid,
                type: dossier.type,
                application,
            });
        }

        return dossier;
    }



    @Transactional()
    @Repository.Operation()
    public async save(principal: Principal, rid: Dossier.Rid, request: API.Save.Request): Promise<API.Save.Response> {
        const { content } = request;

        return this.trx
            .updateTable('dossier.dossier')
            .set({ content: json(content) })
            .where('rid', '=', rid)
            .returning('rid')
            .executeTakeFirstOrThrow();
    }



    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async delete(principal: Principal.Service, @AllowTrashed() rid: Dossier.Rid): Promise<void> {
        await this.trx
            .deleteFrom('dossier.dossier')
            .where('rid', '=', rid)
            .execute();
    }
}
