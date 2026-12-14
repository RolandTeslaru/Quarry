import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Mediaset, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { MediasetsDB } from './mediasets.db';

import API = Mediaset.API;



@Injectable()
export class MediasetRepository extends Repository<MediasetsDB.Tables> {

    public constructor(
        public readonly resources: ResourceRepository, // @EnsureResource's
        private readonly audit:    AuditRepository,
    ) {
        super();
    }



    @Transactional()
    @Repository.Operation()
    @EnsureResource('mediaset')
    public async create(
        principal: Principal,
        values:    API.Create.Request & { rid: Mediaset.Rid },
    ): Promise<Mediaset> {

        const row = await this.trx
            .insertInto('mediasets.mediaset')
            .values({
                rid:            values.rid,
                schema_type:    values.schemaType,
                primary_format: values.primaryFormat,
            })
            .returningAll()
            .executeTakeFirstOrThrow();

        return MediasetsDB.Mediaset.toDomain({
            ...this.resource,
            ...row,
        });
    }



    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal): Promise<Mediaset[]> {

        const rows = await this.select()
            .where(isLive('resource.rid'))
            .orderBy('resource.name')
            .execute();

        return rows.map(MediasetsDB.Mediaset.toDomain);
    }



    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Mediaset.Rid): Promise<Mediaset | null> {

        const row = await this.select()
            .where('resource.rid', '=', rid)
            .executeTakeFirst();

        return row ? MediasetsDB.Mediaset.toDomain(row) : null;
    }



    @Transactional()
    @Repository.Operation({ accepts: ['user'] })
    public async open(
        principal:   Principal.User,
        rid:         Mediaset.Rid,
        application: Platform.Application.Id,
    ): Promise<Mediaset | null> {

        const mediaset = await this.get(principal, rid);

        if (mediaset) {
            await this.audit.recordOpen(principal, {
                rid,
                type: mediaset.type,
                application,
            });
        }

        return mediaset;
    }



    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async delete(principal: Principal.Service, @AllowTrashed() rid: Mediaset.Rid): Promise<void> {
        await this.trx
            .deleteFrom('mediasets.mediaset')
            .where('rid', '=', rid)
            .execute();
    }



    private select() {
        return this.trx
            .selectFrom('mediasets.mediaset as m')
            .innerJoin('library.resource as resource', 'resource.rid', 'm.rid')
            .selectAll('resource')
            .select(['m.schema_type', 'm.primary_format']);
    }
}
