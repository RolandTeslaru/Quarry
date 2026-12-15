import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { Gatekeeper, Library, MCP } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';

import Tools = Gatekeeper.MCP;



@Injectable()
export class GatekeeperTools {

    public constructor(
        private readonly gatekeeper: GatekeeperService,
        private readonly library:    LibraryService,
    ) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_gatekeeper_access'),
        description:  'Check your effective actions on a resource by path or RID, including inherited access.',
        inputSchema:  Tools.Access.Request,
        outputSchema: Tools.Access.Response,
        annotations:  { readOnlyHint: true },
    })
    public async access(
        request: Tools.Access.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Access.Response> {

        const { reference } = request;

        const rid = await this.library.resolveReference(principal, reference, Library.Resource.Rid);

        await this.library.get(principal, rid);

        const rank = await this.gatekeeper.rank(principal, rid);

        return {
            rid,
            actions: Gatekeeper.Action.Name.options.filter(action => Gatekeeper.Action.isAllowed(rank, action)),
        };
    }
}
