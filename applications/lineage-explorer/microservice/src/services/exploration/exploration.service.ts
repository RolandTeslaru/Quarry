import { Injectable, NotFoundException } from '@nestjs/common';
import { type Library, LineageExplorer, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { RequireUserPrincipal } from '@quarry/platform-kernel/auth/require-user-principal';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { Purges } from '@quarry/platform-kernel/services/Library/services/trash/purges.decorator';
import { ExplorationRepository } from './exploration.repository';

import API         = LineageExplorer.API.Exploration;
import Exploration = LineageExplorer.Exploration;

const SERVICE = Principal.SELF('lineage-explorer.exploration');

/**
 * Saved explorations: create, list, open, save. Rows are plain, so row-level security decides who may do
 * what. Lineage is the Library's: an exploration holds its nodes, and opening it reads its graph.
 */
@Injectable()
export class ExplorationService {

    constructor(
        private readonly library:    LibraryService,
        private readonly repository: ExplorationRepository,
    ) {}



    public async create(principal: Principal, request: API.Create.Request): Promise<Exploration> {
        return this.repository.create(principal, {
            rid:         Exploration.createRid(),
            name:        request.name,
            description: request.description,
            parentRid:   request.parentRid,
            branch:      request.branch,
            nodes:       request.nodes,
            legend:      request.legend,
            edgeType:    request.edgeType,
        });
    }



    public async list(principal: Principal, request: API.List.Request): Promise<API.List.Response> {
        return this.repository.list(principal, request);
    }



    // The open recorded with the read (audit).
    @RequireUserPrincipal('Only users open pages')
    public async open(
        principal:   Principal.User,
        rid:         Exploration.Rid,
        application: Platform.Application.Id,
    ): Promise<API.Open.Response> {
        const exploration = await this.repository.open(principal, rid, application);

        if (!exploration)
            throw new NotFoundException('Not found');

        const nodeRids = Object.keys(exploration.nodes) as Library.Resource.Rid[];
        const { resources, edges } = await this.library.lineage.getGraph(principal, nodeRids, exploration.branch);

        return {
            exploration,
            graph: LineageExplorer.Graph.rehydrate(exploration, resources, edges),
        };
    }



    public async save(
        principal: Principal,
        rid:       Exploration.Rid,
        request:   API.Save.Request,
    ): Promise<Exploration> {
        await this.repository.save(principal, rid, request);

        const exploration = await this.repository.get(principal, rid);

        if (!exploration)
            throw new NotFoundException('Not found');

        return exploration;
    }



    @Purges('lineage-exploration')
    private async purge(rid: Exploration.Rid): Promise<void> {
        await this.repository.delete(SERVICE, rid);
    }
}
