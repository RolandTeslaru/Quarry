import { Controller, Get, Param, Query } from '@nestjs/common';
import { CodeWorkspace } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { CIService } from '../ci.service';

import CI = CodeWorkspace.CI;

const WorkspaceRidParam = new ZodPipe(CodeWorkspace.Rid);

/** A workspace's check runs (`/api/code-workspaces/:rid/check-runs`). Mirrors CodeWorkspace.CI.API in @quarry/shared. */
@Controller('code-workspaces')
export class CIController {

    constructor(private readonly ci: CIService) {}

    @Get(':rid/check-runs')
    async listCheckRuns(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', WorkspaceRidParam) rid: CodeWorkspace.Rid,
        @Query(new ZodPipe(CI.API.ListCheckRuns.Query)) query: CI.API.ListCheckRuns.Query,
    ): Promise<CI.API.ListCheckRuns.Response> {
        return this.ci.listCheckRuns(principal, rid, query);
    }

    @Get(':rid/check-runs/:checkRunRid')
    async getCheckRun(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', WorkspaceRidParam) rid: CodeWorkspace.Rid,
        @Param('checkRunRid', new ZodPipe(CI.Check.Run.Rid)) checkRunRid: CI.Check.Run.Rid,
    ): Promise<CI.API.GetCheckRun.Response> {
        return { checkRun: await this.ci.getCheckRun(principal, rid, checkRunRid) };
    }
}
