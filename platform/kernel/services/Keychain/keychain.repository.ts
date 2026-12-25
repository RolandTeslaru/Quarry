import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { Foundations, Keychain, type Library } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireAffected } from '@quarry/platform-kernel/db/errors';
import { getContainsPattern } from '@quarry/platform-kernel/db/like';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { KeychainDB } from './keychain.db';

import Credential = Keychain.Credential;
import Pagination = Foundations.Pagination;
import Template   = Keychain.Credential.Template;

const SORTS = {
    name:      sql`lower(r.name)`,
    updatedAt: sql`r.updated_at`,
};

/** A credential with its blob, for the service to decrypt or hand on; never returned by the API. */
export type StoredCredential = {
    credential: Credential;
    blob:       Credential.Blob;
};

@Injectable()
export class KeychainRepository extends Repository<KeychainDB.Tables> {

    constructor(public readonly resources: ResourceRepository) {          // @EnsureResource's
        super();
    }



    @Transactional()
    @Repository.Operation()
    @EnsureResource('credential')
    public async create(principal: Principal, values: {
        rid:         Credential.Rid;
        name:        string;
        description: string | null;
        parentRid:   Library.Resource.Rid;
        templateId:  Template.Id;
        blob:        Credential.Blob;
    }): Promise<Credential> {
        const row = await this.trx
            .insertInto('keychain.credential')
            .values({
                rid:         values.rid,
                template_id: values.templateId,
                blob:        values.blob,
                updated_by:  Principal.actorOf(principal),
            })
            .returningAll()
            .executeTakeFirstOrThrow();

        return KeychainDB.Credential.toDomain(row, this.resource);
    }



    // Live only: @Repository.Operation checks it and its ancestors aren't trashed.
    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Credential.Rid): Promise<StoredCredential | null> {
        const row = await this.trx
            .selectFrom('keychain.credential as c')
            .innerJoin('library.resource as r', 'r.rid', 'c.rid')
            .selectAll('r')
            .select(['c.template_id', 'c.blob'])
            .where('c.rid', '=', rid)
            .executeTakeFirst();

        if (!row)
            return null;

        const { template_id, blob, ...resource } = row;

        return {
            credential: KeychainDB.Credential.toDomain({ template_id }, resource),
            blob,
        };
    }



    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal, request: Keychain.API.Credential.List.Request): Promise<Keychain.API.Credential.List.Response> {

        const { query, sort, templateId, offset, limit } = request;

        let matches = this.trx
            .selectFrom('keychain.credential as c')
            .innerJoin('library.resource as r', 'r.rid', 'c.rid')
            .selectAll('r')
            .select('c.template_id')
            .where(isLive('r.rid'));

        if (query)
            matches = matches.where('r.name', 'ilike', getContainsPattern(query));

        if (templateId)
            matches = matches.where('c.template_id', '=', templateId);

        const rows = await matches
            .orderBy(SORTS[sort.by], sort.direction)
            .orderBy('r.rid')
            .offset(offset)
            .limit(limit + 1)
            .execute();

        const { items, nextOffset } = Pagination.Offset.toPage(rows, request);

        return {
            credentials: items.map(({ template_id, ...resource }) =>
                KeychainDB.Credential.toDomain({ template_id }, resource)),
            nextOffset,
        };
    }



    @Transactional()
    @Repository.Operation()
    public async setBlob(principal: Principal, rid: Credential.Rid, blob: Credential.Blob): Promise<void> {
        requireAffected(await this.trx
            .updateTable('keychain.credential')
            .set({
                blob,
                updated_by: Principal.actorOf(principal),
                updated_at: new Date(),
            })
            .where('rid', '=', rid)
            .executeTakeFirstOrThrow());
    }



    // Gone already is fine: a purge may run twice.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async delete(principal: Principal.Service, @AllowTrashed() rid: Credential.Rid): Promise<void> {
        await this.trx
            .deleteFrom('keychain.credential')
            .where('rid', '=', rid)
            .execute();
    }
}
