import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { MCP, ObjectExplorer } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { ObjectExplorerService } from '../object-explorer.service';

import API   = ObjectExplorer.API.Exploration;
import Tools = ObjectExplorer.MCP;



@Injectable()
export class ObjectExplorerTools {

    public constructor(
        private readonly explorations: ObjectExplorerService,
        private readonly library:      LibraryService,
    ) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_object_explorer_create'),
        description:  'Create an empty object exploration in a Library project or folder.',
        inputSchema:  API.Create.Request,
        outputSchema: Tools.Response,
        annotations:  { destructiveHint: false },
    })
    public async create(
        request: API.Create.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Response> {

        const exploration = await this.explorations.create(principal, request);

        return getDetails(exploration);
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_object_explorer_get'),
        description:  'Get the Library details of an object exploration by path or RID.',
        inputSchema:  Tools.Get,
        outputSchema: Tools.Response,
        annotations:  { readOnlyHint: true },
    })
    public async get(
        request: Tools.Get,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Response> {

        const { reference } = request;

        const rid         = await this.library.resolveReference(principal, reference, ObjectExplorer.Exploration.Rid);
        const exploration = await this.explorations.get(principal, rid);

        return getDetails(exploration);
    }
}



function getDetails(exploration: ObjectExplorer.Exploration): Tools.Response {
    return {
        rid:         exploration.rid,
        parentRid:   exploration.parentRid,
        name:        exploration.name,
        description: exploration.description,
    };
}
