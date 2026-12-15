import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { DataConnection, Keychain, Library, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { json } from '@quarry/platform-kernel/db/table';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { DataConnectionDB } from '../../data-connection.db';

import API        = DataConnection.API.Source;
import Source     = DataConnection.Source;
import Credential = Keychain.Credential;
import Resource   = Library.Resource;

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
    public async list(principal: Principal, query: API.List.Query): Promise<Source[]> {

        const { definitionId, offset, limit } = query;

        let sources = this.trx
            .selectFrom('data_connection.source as s')
            .innerJoin('library.resource as r', 'r.rid', 's.rid')
            .selectAll('r')
            .select(['s.rid as source_rid', 's.definition_id', 's.config', 's.credential_rid', 's.output_folder_rid'])
            .where(isLive('r.rid'))
            .orderBy('r.name')
            .orderBy('s.rid');

        if (definitionId !== undefined)
            sources = sources.where('s.definition_id', '=', definitionId);

        if (offset !== undefined)
            sources = sources.offset(offset);

        if (limit !== undefined)
            sources = sources.limit(limit);

        const rows = await sources.execute();

        return rows.map(({ source_rid, definition_id, config, credential_rid, output_folder_rid, ...resource }) => {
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
