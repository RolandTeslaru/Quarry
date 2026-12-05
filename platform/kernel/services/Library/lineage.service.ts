import { Injectable } from '@nestjs/common';
import { Foundations, Library } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { LibraryDB } from './library.db';
import { LineageRepository } from './lineage.repository';

import Lineage  = Library.Lineage;
import Resource = Library.Resource;

/**
 * How resources feed each other (docs/design/lineage.md). Reached as `library.lineage`.
 * Row-level security decides what shows. A read goes one hop unless a walk says otherwise.
 */
@Injectable()
export class LineageService {

    constructor(private readonly repository: LineageRepository) {}



    // Everything the declarer has on the branch. Call it inside the transaction that publishes what the edges describe.
    public async replace(
        principal:     Principal,
        declaredByRid: Resource.Rid,
        branch:        Foundations.Branch,
        edges:         Pick<Lineage.Edge, 'upstreamRid' | 'downstreamRid'>[],
    ): Promise<Lineage.Edge[]> {
        const rows = await this.repository.replace(principal, declaredByRid, branch, edges);

        return rows.map(LibraryDB.LineageEdge.toDomain);
    }



    // On every branch, for a producer that's gone. Trashed is fine.
    public async removeAll(principal: Principal, declaredByRid: Resource.Rid): Promise<void> {
        await this.repository.removeAll(principal, declaredByRid);
    }



    public async getUpstream(
        principal: Principal,
        rid:       Resource.Rid,
        branch:    Foundations.Branch,
        walk:      Lineage.Walk = Lineage.Walk.ONE_HOP,
    ): Promise<Lineage.Graph> {
        const rows = await this.repository.getUpstream(principal, rid, branch, walk);

        return LibraryDB.LineageGraph.toDomain(rows);
    }



    // One walk from all of them: only through resources of these types, if given.
    public async getUpstreamOfMany(
        principal: Principal,
        rids:      Resource.Rid[],
        branch:    Foundations.Branch,
        walk:      Lineage.Walk,
        types?:    Resource.Type[],
    ): Promise<Lineage.Graph> {
        const rows = await this.repository.getUpstreamOfMany(principal, rids, branch, walk, types);

        return LibraryDB.LineageGraph.toDomain(rows);
    }



    public async getDownstream(
        principal: Principal,
        rid:       Resource.Rid,
        branch:    Foundations.Branch,
        walk:      Lineage.Walk = Lineage.Walk.ONE_HOP,
    ): Promise<Lineage.Graph> {
        const rows = await this.repository.getDownstream(principal, rid, branch, walk);

        return LibraryDB.LineageGraph.toDomain(rows);
    }



    // An end that's trashed or hidden leaves its edges out.
    public async getEdgesBetween(
        principal: Principal,
        rids:      Resource.Rid[],
        branch:    Foundations.Branch,
    ): Promise<Lineage.Edge[]> {
        const rows = await this.repository.getEdgesBetween(principal, rids, branch);

        return rows.map(LibraryDB.LineageEdge.toDomain);
    }



    // Those that are live and visible, and the edges among them.
    public async getGraph(
        principal: Principal,
        rids:      Resource.Rid[],
        branch:    Foundations.Branch,
    ): Promise<Lineage.Graph> {
        const rows = await this.repository.getGraph(principal, rids, branch);

        return LibraryDB.LineageGraph.toDomain(rows);
    }



    // What breaks when these go: the live resources outside them that one of them feeds directly, on any branch.
    public async getDownstreamOutsideMany(principal: Principal, rids: Resource.Rid[]): Promise<Resource.Base[]> {
        const rows = await this.repository.getDownstreamOutsideMany(principal, rids);

        return rows.map(LibraryDB.Resource.toBase);
    }



    // Main first, as every dataset has it, then every other branch with lineage the caller can see.
    public async getBranches(principal: Principal): Promise<Foundations.Branch[]> {
        const branches: Foundations.Branch[] = [Foundations.MAIN_BRANCH];

        for (const branch of await this.repository.getBranches(principal))
            if (branch !== Foundations.MAIN_BRANCH)
                branches.push(branch);

        return branches;
    }
}
