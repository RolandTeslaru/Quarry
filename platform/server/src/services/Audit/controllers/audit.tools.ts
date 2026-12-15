import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { Audit, MCP } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { AuditService } from '@quarry/platform-kernel/services/Audit/audit.service';

import Tools = Audit.MCP;



@Injectable()
export class AuditTools {

    public constructor(private readonly audit: AuditService) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_audit_list_events'),
        description:  'Workspace admins only. Filter recent activity by user, resource or action. Pass nextBefore as before.',
        inputSchema:  Tools.List.Request,
        outputSchema: Tools.List.Response,
        annotations:  { readOnlyHint: true },
    })
    public async list(
        request: Tools.List.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.List.Response> {

        const { limit } = request;

        const rows = await this.audit.list(principal, {
            ...request,
            limit: limit + 1,
        });

        return {
            events: rows.slice(0, limit).map(event => ({
                id:           event.id,
                at:           event.at.toISOString(),
                userRid:      event.userRid,
                resourceRid:  event.resourceRid,
                resourceName: event.resourceName,
                action:       event.action,
            })),
            nextBefore: rows.length > limit ? rows[limit - 1].id : null,
        };
    }
}
