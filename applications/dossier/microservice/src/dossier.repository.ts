import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { Dossier, Foundations, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { getContainsPattern } from '@quarry/platform-kernel/db/like';
import { json } from '@quarry/platform-kernel/db/table';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { DossierDB } from './dossier.db';

import API        = Dossier.API;
import Pagination = Foundations.Pagination;

const SORTS = {
    name:      sql`lower(resource.name)`,
    updatedAt: sql`resource.updated_at`,
};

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
            .returning(['content', 'revision'])
            .executeTakeFirstOrThrow();

        return DossierDB.toDomain(this.resource, row);
    }



    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal, request: API.List.Request): Promise<API.List.Response> {

        const { query, sort, offset, limit } = request;

        let matches = this.trx
            .selectFrom('dossier.dossier as dossier')
            .innerJoin('library.resource as resource', 'resource.rid', 'dossier.rid')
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
            dossiers: items.map(DossierDB.toMeta),
            nextOffset,
        };
    }



    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Dossier.Rid): Promise<Dossier | null> {

        const row = await this.trx
            .selectFrom('dossier.dossier as dossier')
            .innerJoin('library.resource as resource', 'resource.rid', 'dossier.rid')
            .selectAll('resource')
            .select(['dossier.content', 'dossier.revision'])
            .where('dossier.rid', '=', rid)
            .executeTakeFirst();

        if (!row)
            return null;

        return DossierDB.toDomain(row, row);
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



    // Null: it was saved again since the request's revision.
    @Transactional()
    @Repository.Operation()
    public async save(
        principal: Principal,
        rid:       Dossier.Rid,
        request:   API.Save.Request,
    ): Promise<API.Save.Response | null> {

        const { content, revision } = request;

        const row = await this.trx
            .updateTable('dossier.dossier')
            .set({
                content:  json(content),
                revision: revision + 1,
            })
            .where('rid', '=', rid)
            .where('revision', '=', revision)
            .returning(['rid', 'revision'])
            .executeTakeFirst();

        return row ?? null;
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
