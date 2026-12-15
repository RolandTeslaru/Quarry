import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { MCP, Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { HolocronService } from '../holocron.service';

import Tools = Ontology.MCP.ObjectType;

@Injectable()
export class IndexationTools {

    public constructor(private readonly holocron: HolocronService) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_ontology_get_indexation'),
        description:  'Inspect the latest index build, last successful index time and live version of an object type.',
        inputSchema:  Tools.Indexation.Request,
        outputSchema: Tools.Indexation.Response,
        annotations:  { readOnlyHint: true },
    })
    public async getIndexation(
        request: Tools.Indexation.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Indexation.Response> {

        const pipeline = await this.holocron.objectType.getPipeline(principal, request.rid);

        if (!pipeline)
            return { pipeline: null };

        return {
            pipeline: {
                status:           pipeline.status,
                latestVersion:    pipeline.latestVersion,
                liveVersion:      pipeline.liveVersion,
                mergedDatasetRid: pipeline.mergedDatasetRid,
                buildRid:         pipeline.buildRid,
                indexedAt:        pipeline.indexedAt?.toISOString() ?? null,
            },
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_ontology_start_indexation'),
        description:  'Start a Forge build to merge edits and index the object type. '
                    + 'If indexing is already in progress, poll quarry_ontology_get_indexation instead.',
        inputSchema:  Tools.Indexation.Request,
        outputSchema: Tools.Indexation.Started,
    })
    public async startIndexation(
        request: Tools.Indexation.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Indexation.Started> {

        await this.holocron.objectType.startIndexation(principal, request.rid);

        const { pipeline } = await this.getIndexation(request, principal);

        return {
            started: true,
            pipeline,
        };
    }
}
