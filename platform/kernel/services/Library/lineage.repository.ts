import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { type Foundations, Library } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { LibraryDB } from './library.db';

import Lineage  = Library.Lineage;
import Resource = Library.Resource;

/** library.lineage_edge. */
@Injectable()
export class LineageRepository extends Repository<LibraryDB.Tables> {

    // Everything the declarer has on the branch.
    @Transactional()
    @Repository.Operation()
    public async replace(
        principal:     Principal,
        declaredByRid: Resource.Rid,
        branch:        Foundations.Branch,
        edges:         Pick<Lineage.Edge, 'upstreamRid' | 'downstreamRid'>[],
    ): Promise<LibraryDB.LineageEdge.Row[]> {
        await this.trx
            .deleteFrom('library.lineage_edge')
            .where('declared_by_rid', '=', declaredByRid)
            .where('branch', '=', branch)
            .execute();

        if (edges.length === 0)
            return [];

        return this.trx
            .insertInto('library.lineage_edge')
            .values(edges.map((edge) => ({
                upstream_rid:    edge.upstreamRid,
                downstream_rid:  edge.downstreamRid,
                branch,
                declared_by_rid: declaredByRid,
            })))
            .returningAll()
            .execute();
    }



    // Everything the declarer has, on every branch: a purged producer's. Gone already is fine: a purge may run twice.
    @Transactional()
    @Repository.Operation()
    public async removeAll(principal: Principal, @AllowTrashed() declaredByRid: Resource.Rid): Promise<void> {
        await this.trx
            .deleteFrom('library.lineage_edge')
            .where('declared_by_rid', '=', declaredByRid)
            .execute();
    }



    @Transactional()
    @Repository.Operation()
    public async getUpstream(
        principal: Principal,
        rid:       Resource.Rid,
        branch:    Foundations.Branch,
        walk:      Lineage.Walk,
    ): Promise<LibraryDB.LineageGraph.Rows> {
        return this.walk([rid], branch, walk, 'downstream_rid', 'upstream_rid');
    }



    // One walk from all of them: only through resources of these types, if given.
    @Transactional()
    @Repository.Operation()
    public async getUpstreamOfMany(
        principal: Principal,
        rids:      Resource.Rid[],
        branch:    Foundations.Branch,
        walk:      Lineage.Walk,
        types?:    Resource.Type[],
    ): Promise<LibraryDB.LineageGraph.Rows> {
        return this.walk(rids, branch, walk, 'downstream_rid', 'upstream_rid', types);
    }



    @Transactional()
    @Repository.Operation()
    public async getDownstream(
        principal: Principal,
        rid:       Resource.Rid,
        branch:    Foundations.Branch,
        walk:      Lineage.Walk,
    ): Promise<LibraryDB.LineageGraph.Rows> {
        return this.walk([rid], branch, walk, 'upstream_rid', 'downstream_rid');
    }



    // Both ends among these, both live and visible.
    @Transactional()
    @Repository.Operation()
    public async getEdgesBetween(
        principal: Principal,
        rids:      Resource.Rid[],
        branch:    Foundations.Branch,
    ): Promise<LibraryDB.LineageEdge.Row[]> {
        if (rids.length === 0)
            return [];

        return this.trx
            .selectFrom('library.lineage_edge as edge')
            .innerJoin('library.resource as upstream', 'upstream.rid', 'edge.upstream_rid')
            .innerJoin('library.resource as downstream', 'downstream.rid', 'edge.downstream_rid')
            .selectAll('edge')
            .where('edge.branch', '=', branch)
            .where('edge.upstream_rid', 'in', rids)
            .where('edge.downstream_rid', 'in', rids)
            .where(isLive('edge.upstream_rid'))
            .where(isLive('edge.downstream_rid'))
            .execute();
    }



    // Those that are live and visible, and the edges among them.
    @Transactional()
    @Repository.Operation()
    public async getGraph(
        principal: Principal,
        rids:      Resource.Rid[],
        branch:    Foundations.Branch,
    ): Promise<LibraryDB.LineageGraph.Rows> {
        if (rids.length === 0)
            return { resources: [], edges: [] };

        const resources = await this.trx
            .selectFrom('library.resource as resource')
            .selectAll('resource')
            .where('resource.rid', 'in', rids)
            .where(isLive('resource.rid'))
            .execute();

        const edges = await this.getEdgesBetween(principal, rids, branch);       // joins this transaction

        return { resources, edges };
    }



    // The live, visible resources outside these that one of them feeds directly, on any branch, by name.
    @Transactional()
    @Repository.Operation()
    public async getDownstreamOutsideMany(principal: Principal, rids: Resource.Rid[]): Promise<LibraryDB.Resource.Row[]> {
        return this.trx
            .selectFrom('library.resource as resource')
            .selectAll('resource')
            .where('resource.rid', 'in', (eb) => eb
                .selectFrom('library.lineage_edge')
                .select('downstream_rid')
                .where('upstream_rid', 'in', rids))
            .where('resource.rid', 'not in', rids)
            .where(isLive('resource.rid'))
            .orderBy('resource.name')
            .execute();
    }



    // Every branch with an edge whose ends are both live and visible.
    @Transactional()
    @Repository.Operation()
    public async getBranches(principal: Principal): Promise<Foundations.Branch[]> {
        const rows = await this.trx
            .selectFrom('library.lineage_edge as edge')
            .innerJoin('library.resource as upstream', 'upstream.rid', 'edge.upstream_rid')
            .innerJoin('library.resource as downstream', 'downstream.rid', 'edge.downstream_rid')
            .select('edge.branch')
            .distinct()
            .where(isLive('edge.upstream_rid'))
            .where(isLive('edge.downstream_rid'))
            .orderBy('edge.branch')
            .execute();

        const branches: Foundations.Branch[] = [];

        for (const row of rows)
            branches.push(row.branch);

        return branches;
    }



    // Hop by hop from the resources, so a hidden or trashed resource stops the walk there. Joining both ends applies
    // library.resource's policy to each: the edge's own policies let a declarer's editors see more.
    private async walk(
        rids:   Resource.Rid[],
        branch: Foundations.Branch,
        walk:   Lineage.Walk,
        from:   'upstream_rid' | 'downstream_rid',
        to:     'upstream_rid' | 'downstream_rid',
        types?: Resource.Type[],
    ): Promise<LibraryDB.LineageGraph.Rows> {
        const edges: LibraryDB.LineageEdge.Row[] = [];
        const visited = new Set<Resource.Rid>(rids);
        let frontier = new Set<Resource.Rid>(rids);

        // The resource each edge leads to: the one a type filter applies to.
        const next = to === 'upstream_rid' ? 'upstream' : 'downstream';

        for (let hop = 0; (walk.depth === null || hop < walk.depth) && frontier.size > 0; hop += 1) {
            let query = this.trx
                .selectFrom('library.lineage_edge as edge')
                .innerJoin('library.resource as upstream', 'upstream.rid', 'edge.upstream_rid')
                .innerJoin('library.resource as downstream', 'downstream.rid', 'edge.downstream_rid')
                .selectAll('edge')
                .where('edge.branch', '=', branch)
                .where(`edge.${from}`, 'in', [...frontier])
                .$if(!walk.includeTrashed, (query) => query.where(isLive(`edge.${to}`)));

            if (types)
                query = query.where(`${next}.type`, 'in', types);

            const rows = await query.execute();

            frontier = new Set();

            for (const row of rows) {
                edges.push(row);

                if (visited.has(row[to]))
                    continue;

                visited.add(row[to]);
                frontier.add(row[to]);
            }
        }

        const resources = await this.trx
            .selectFrom('library.resource')
            .selectAll()
            .where('rid', 'in', [...visited])
            .execute();

        return { resources, edges };
    }
}
