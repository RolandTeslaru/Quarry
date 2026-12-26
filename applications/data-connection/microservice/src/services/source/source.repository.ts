import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { DataConnection, Foundations, Keychain, Library, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { getContainsPattern } from '@quarry/platform-kernel/db/like';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { json } from '@quarry/platform-kernel/db/table';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { DataConnectionDB } from '../../data-connection.db';

import API        = DataConnection.API.Source;
import Credential = Keychain.Credential;
import Pagination = Foundations.Pagination;
import Resource   = Library.Resource;
import Source     = DataConnection.Source;

const SORTS = {
    name:      sql`lower(r.name)`,
    updatedAt: sql`r.updated_at`,
};

@Injectable()
export class SourceRepository extends Repository<DataConnectionDB.Tables> {

    public constructor(
        public readonly resources: ResourceRepository,  // @EnsureResource's
        private readonly audit:    AuditRepository,
    ) {
        super();
    }



    @Transactional()
    @Repository.Operation()
    @EnsureResource('source')
    public async create(principal: Principal, values: {
        rid:             Source.Rid;
        name:            string;
        description:     string | null;
        parentRid:       Resource.Rid;
        definitionId:    Source.DefinitionId;
        config:          Source.Config;           // already validated against the definition
        credentialRid:   Credential.Rid | null;   // already checked: live, readable, of the definition's template
        outputFolderRid: Resource.Rid | null;     // already checked: a live project or folder the user can see
    }): Promise<Source> {
        const source = await this.trx
            .insertInto('data_connection.source')
            .values({
                rid:               values.rid,
                definition_id:     values.definitionId,
                config:            json(values.config),
                credential_rid:    values.credentialRid,
                output_folder_rid: values.outputFolderRid,
            })
            .returningAll()
            .executeTakeFirstOrThrow();

        return DataConnectionDB.Source.toDomain(source, this.resource);
    }



    // Live only.
    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Source.Rid): Promise<Source | null> {
        const row = await this.trx
            .selectFrom('data_connection.source as s')
            .innerJoin('library.resource as r', 'r.rid', 's.rid')
            .selectAll('r')
            .select(['s.definition_id', 's.config', 's.credential_rid', 's.output_folder_rid'])
            .where('s.rid', '=', rid)
            .where('r.trashed_at', 'is', null)
            .executeTakeFirst();

        if (!row)
            return null;

        const { definition_id, config, credential_rid, output_folder_rid, ...resource } = row;

        const source = {
            rid,
            type: 'source' as const,
            definition_id,
            config,
            credential_rid,
            output_folder_rid,
        };

        return DataConnectionDB.Source.toDomain(source, resource);
    }



    // With the audit `open`, in one transaction. Null: not there, or not theirs to see.
    @Transactional()
    @Repository.Operation({ accepts: ['user'] })
    public async open(
        principal:   Principal.User,
        rid:         Source.Rid,
        application: Platform.Application.Id,
    ): Promise<Source | null> {
        const source = await this.get(principal, rid);          // joins this transaction

        if (source)
            await this.audit.recordOpen(principal, { rid, type: 'source', application });

        return source;
    }



    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal, request: API.List.Request): Promise<API.List.Response> {

        const { query, sort, definitionId, offset, limit } = request;

        let matches = this.trx
            .selectFrom('data_connection.source as s')
            .innerJoin('library.resource as r', 'r.rid', 's.rid')
            .selectAll('r')
            .select(['s.rid as source_rid', 's.definition_id', 's.config', 's.credential_rid', 's.output_folder_rid'])
            .where(isLive('r.rid'));

        if (query)
            matches = matches.where('r.name', 'ilike', getContainsPattern(query));

        if (definitionId)
            matches = matches.where('s.definition_id', '=', definitionId);

        const rows = await matches
            .orderBy(SORTS[sort.by], sort.direction)
            .orderBy('r.rid')
            .offset(offset)
            .limit(limit + 1)
            .execute();

        const { items, nextOffset } = Pagination.Offset.toPage(rows, request);

        const sources = items.map(({ source_rid, definition_id, config, credential_rid, output_folder_rid, ...resource }) => {
            const source = {
                rid:  source_rid,
                type: 'source' as const,
                definition_id,
                config,
                credential_rid,
                output_folder_rid,
            };

            return DataConnectionDB.Source.toDomain(source, resource);
        });

        return {
            sources,
            nextOffset,
        };
    }



    // Its syncs go with it (cascade). Gone already is fine: a purge may run twice.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async delete(principal: Principal.Service, @AllowTrashed() rid: Source.Rid): Promise<void> {
        await this.trx
            .deleteFrom('data_connection.source')
            .where('rid', '=', rid)
            .execute();
    }
}
