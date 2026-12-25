import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { Foundations, type Library, LineageExplorer, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireAffected } from '@quarry/platform-kernel/db/errors';
import { getContainsPattern } from '@quarry/platform-kernel/db/like';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { json } from '@quarry/platform-kernel/db/table';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { LineageExplorerDB } from './lineage-explorer.db';

import API         = LineageExplorer.API.Exploration;
import Exploration = LineageExplorer.Exploration;
import Pagination  = Foundations.Pagination;

const SORTS = {
    name:      sql`lower(r.name)`,
    updatedAt: sql`r.updated_at`,
};

/** lineage_explorer.exploration (and its library row). */
@Injectable()
export class ExplorationRepository extends Repository<LineageExplorerDB.Tables> {

    constructor(
        public readonly resources: ResourceRepository,  // @EnsureResource's
        private readonly audit:    AuditRepository,
    ) {
        super();
    }



    /** Library row (via @EnsureResource) + exploration row, in one transaction. */
    @Transactional()
    @Repository.Operation()
    @EnsureResource('lineage-exploration')
    public async create(principal: Principal, values: {
        rid:         Exploration.Rid;
        name:        string;
        description: string | null;
        parentRid:   Library.Resource.Rid;
        branch:      Foundations.Branch;
        nodes:       Exploration['nodes'];
        legend:      LineageExplorer.Legend;
        edgeType:    Exploration['edgeType'];
    }): Promise<Exploration> {
        const exploration = await this.trx
            .insertInto('lineage_explorer.exploration')
            .values({
                rid:       values.rid,
                branch:    values.branch,
                nodes:     json(values.nodes),
                legend:    json(values.legend),
                edge_type: values.edgeType,
            })
            .returningAll()
            .executeTakeFirstOrThrow();

        return LineageExplorerDB.Exploration.toDomain(exploration, this.resource);
    }



    /** Live explorations only. */
    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Exploration.Rid): Promise<Exploration | null> {
        const row = await this.trx
            .selectFrom('lineage_explorer.exploration as e')
            .innerJoin('library.resource as r', 'r.rid', 'e.rid')
            .selectAll('r')
            .select(['e.branch', 'e.nodes', 'e.legend', 'e.edge_type'])
            .where('e.rid', '=', rid)
            .where('r.trashed_at', 'is', null)
            .executeTakeFirst();

        if (!row)
            return null;

        const { branch, nodes, legend, edge_type, ...resource } = row;

        return LineageExplorerDB.Exploration.toDomain({ rid, type: 'lineage-exploration', branch, nodes, legend, edge_type }, resource);
    }



    /** An app opening the exploration: it, and the audit `open`, in one transaction. Null: not there, or not theirs to see. */
    @Transactional()
    @Repository.Operation({ accepts: ['user'] })
    public async open(principal: Principal.User, rid: Exploration.Rid, application: Platform.Application.Id): Promise<Exploration | null> {
        const exploration = await this.get(principal, rid);     // joins this transaction

        if (exploration)
            await this.audit.recordOpen(principal, { rid, type: 'lineage-exploration', application });     // joins this transaction

        return exploration;
    }



    /** A page of the live explorations the user can read (RLS), without their nodes. */
    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal, request: API.List.Request): Promise<API.List.Response> {

        const { query, sort, offset, limit } = request;

        let matches = this.trx
            .selectFrom('lineage_explorer.exploration as e')
            .innerJoin('library.resource as r', 'r.rid', 'e.rid')
            .selectAll('r')
            .select('e.branch')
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
            explorations: items.map(({ branch, ...resource }) =>
                LineageExplorerDB.Exploration.toMeta({ branch }, resource)),
            nextOffset,
        };
    }



    @Transactional()
    @Repository.Operation()
    public async save(principal: Principal, rid: Exploration.Rid, request: API.Save.Request): Promise<void> {
        requireAffected(await this.trx
            .updateTable('lineage_explorer.exploration')
            .set({
                nodes:     json(request.nodes),
                legend:    json(request.legend),
                edge_type: request.edgeType,
                branch:    request.branch,
            })
            .where('rid', '=', rid)
            .executeTakeFirst());
    }



    // Gone already is fine: a purge may run twice.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async delete(principal: Principal.Service, @AllowTrashed() rid: Exploration.Rid): Promise<void> {
        await this.trx
            .deleteFrom('lineage_explorer.exploration')
            .where('rid', '=', rid)
            .execute();
    }
}
