import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { MCP, Constellation } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { ConstellationService } from '../constellation.service';

import API   = Constellation.API;
import Tools = Constellation.MCP;



@Injectable()
export class ConstellationTools {

    public constructor(
        private readonly constellations: ConstellationService,
        private readonly library:        LibraryService,
    ) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_constellation_create'),
        description:  'Create an empty constellation in a Library project or folder.',
        inputSchema:  API.Create.Request,
        outputSchema: Tools.Response,
        annotations:  { destructiveHint: false },
    })
    public async create(
        request: API.Create.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Response> {

        const constellation = await this.constellations.create(principal, request);

        return getDetails(constellation);
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_constellation_get'),
        description:  'Get the Library details of a constellation by path or RID.',
        inputSchema:  Tools.Get,
        outputSchema: Tools.Response,
        annotations:  { readOnlyHint: true },
    })
    public async get(
        request: Tools.Get,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Response> {

        const { reference } = request;

        const rid           = await this.library.resolveReference(principal, reference, Constellation.Rid);
        const constellation = await this.constellations.get(principal, rid);

        return getDetails(constellation);
    }
}



function getDetails(constellation: Constellation): Tools.Response {
    return {
        rid:         constellation.rid,
        parentRid:   constellation.parentRid,
        name:        constellation.name,
        description: constellation.description,
    };
}
