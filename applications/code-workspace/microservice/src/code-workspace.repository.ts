import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { CodeWorkspace, Foundations, Library, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { getContainsPattern } from '@quarry/platform-kernel/db/like';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { CodeWorkspaceDB } from './code-workspace.db';

import Pagination = Foundations.Pagination;
import Resource   = Library.Resource;
import Template   = CodeWorkspace.Template;

const SORTS = {
    name:      sql`lower(r.name)`,
    updatedAt: sql`r.updated_at`,
};

/** code_workspace.workspace (and its library row). Check runs are CI's (CheckRunRepository). */
@Injectable()
export class CodeWorkspaceRepository extends Repository<CodeWorkspaceDB.Tables> {

    constructor(
        public readonly resources: ResourceRepository,  // @EnsureResource's
        private readonly audit:    AuditRepository,
    ) {
        super();
    }



    @Transactional()
    @Repository.Operation()
    @EnsureResource('workspace')
    public async create(principal: Principal, values: {
        rid:         CodeWorkspace.Rid;
        name:        string;
        description: string | null;
        parentRid:   Resource.Rid;
        templateId:  Template.Id;
    }): Promise<CodeWorkspace> {
        const row = await this.trx
            .insertInto('code_workspace.workspace')
            .values({
                rid:         values.rid,
                template_id: values.templateId,
            })
            .returningAll()
            .executeTakeFirstOrThrow();

        return CodeWorkspaceDB.Workspace.toDomain(row, this.resource);
    }



    // Live only: @Repository.Operation checks the workspace and its ancestors aren't trashed.
    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: CodeWorkspace.Rid): Promise<CodeWorkspace | null> {
        const row = await this.trx
            .selectFrom('code_workspace.workspace as w')
            .innerJoin('library.resource as r', 'r.rid', 'w.rid')
            .selectAll('r')
            .select('w.template_id')
            .where('w.rid', '=', rid)
            .executeTakeFirst();

        if (!row)
            return null;

        const { template_id, ...resource } = row;

        return CodeWorkspaceDB.Workspace.toDomain({ template_id }, resource);
    }



    // With the audit `open`, in one transaction. Null: not there, or not theirs to see.
    @Transactional()
    @Repository.Operation({ accepts: ['user'] })
    public async open(
        principal:   Principal.User,
        rid:         CodeWorkspace.Rid,
        application: Platform.Application.Id,
    ): Promise<CodeWorkspace | null> {
        const workspace = await this.get(principal, rid);           // joins this transaction

        if (workspace)
            await this.audit.recordOpen(principal, { rid, type: 'workspace', application });

        return workspace;
    }



    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal, request: CodeWorkspace.API.List.Request): Promise<CodeWorkspace.API.List.Response> {

        const { query, sort, offset, limit } = request;

        let matches = this.trx
            .selectFrom('code_workspace.workspace as w')
            .innerJoin('library.resource as r', 'r.rid', 'w.rid')
            .selectAll('r')
            .select('w.template_id')
            .where(isLive('r.rid'));

        if (query)
            matches = matches.where('r.name', 'ilike', getContainsPattern(query));

        const rows = await matches
            .orderBy(SORTS[sort.by], sort.direction)
            .orderBy('r.rid')
            .offset(offset)
            .limit(limit + 1)
            .execute();

        const { items, nextOffset } = Pagination.Offset.toPage(rows, request);

        return {
            workspaces: items.map(({ template_id, ...resource }) =>
                CodeWorkspaceDB.Workspace.toDomain({ template_id }, resource)),
            nextOffset,
        };
    }



    // Its check runs go with it (cascade). Gone already is fine: a purge may run twice.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async delete(principal: Principal.Service, @AllowTrashed() rid: CodeWorkspace.Rid): Promise<void> {
        await this.trx
            .deleteFrom('code_workspace.workspace')
            .where('rid', '=', rid)
            .execute();
    }
}
