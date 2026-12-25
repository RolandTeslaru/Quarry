import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { Identity, MCP } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';

import Tools = Identity.MCP;



@Injectable()
export class IdentityTools {

    public constructor(private readonly identity: IdentityService) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_identity_me'),
        description:  'Identify the current member and workspace role. Resource access depends on grants.',
        outputSchema: Tools.Member,
        annotations:  { readOnlyHint: true },
    })
    public async me(@CurrentPrincipal() principal: Principal.User): Promise<Tools.Member> {
        const { rid, displayName, workspaceRole } = await this.identity.me(principal);

        return {
            rid,
            displayName,
            workspaceRole,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_identity_directory'),
        description:  'Look up users or groups by part of a name or RID. Returns names and RIDs only.',
        inputSchema:  Tools.Directory.Request,
        outputSchema: Tools.Directory.Response,
        annotations:  { readOnlyHint: true },
    })
    public async directory(
        request: Tools.Directory.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Directory.Response> {

        const { kind, query } = request;

        const entries: Tools.Directory.Response['items'] = [];

        if (kind === 'user') {
            for (const user of await this.identity.getAllUsers(principal))
                entries.push({
                    rid:  user.rid,
                    name: user.displayName,
                });
        } else {
            for (const group of await this.identity.listGroups(principal))
                entries.push({
                    rid:  group.rid,
                    name: group.name,
                });
        }

        const term    = query.toLowerCase();
        const matches = entries.filter(entry => entry.name.toLowerCase().includes(term) || entry.rid === query);

        return MCP.Page.select(matches, request);
    }
}
