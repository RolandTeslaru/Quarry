import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CodeWorkspace } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { CodeWorkspaceService } from '../code-workspace.service';

import API = CodeWorkspace.API;
const WorkspaceRidParam = new ZodPipe(CodeWorkspace.Rid);

/** Mirrors CodeWorkspace.API in @quarry/shared. Renaming, moving, trashing and sharing go through Library and Gatekeeper, as for any resource. */
@Controller('code-workspaces')
export class CodeWorkspaceController {

    constructor(private readonly service: CodeWorkspaceService) {}

    @Get('templates')
    async getTemplates(): Promise<API.ListTemplates.Response> {
        return { templates: await this.service.getTemplates() };
    }

    @Post('list')
    @HttpCode(200)
    async list(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.List.Request)) body: API.List.Request,
    ): Promise<API.List.Response> {
        return this.service.list(principal, body);
    }

    @Post()
    async create(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Create.Request)) body: API.Create.Request,
    ): Promise<API.Create.Response> {
        return { workspace: await this.service.create(principal, body) };
    }

    /** An app opened the workspace's page: the workspace, the open recorded (audit). */
    @Post(':rid/open')
    @HttpCode(200)
    async open(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', WorkspaceRidParam) rid: CodeWorkspace.Rid,
        @Body(new ZodPipe(API.Open.Request)) body: API.Open.Request,
    ): Promise<API.Open.Response> {
        return { workspace: await this.service.open(principal, rid, body.application) };
    }

    /** The caller's session: started or reused; the IDE's URL. */
    @Post(':rid/session')
    @HttpCode(200)
    async openSession(@CurrentPrincipal() principal: Principal.User, @Param('rid', WorkspaceRidParam) rid: CodeWorkspace.Rid): Promise<API.OpenSession.Response> {
        return { url: await this.service.ideSessions.open(principal, rid) };
    }

    /** The caller's session: a fresh container from the current runtime image, the working copy kept; the IDE's URL. */
    @Post(':rid/session/restart')
    @HttpCode(200)
    async restartSession(@CurrentPrincipal() principal: Principal.User, @Param('rid', WorkspaceRidParam) rid: CodeWorkspace.Rid): Promise<API.RestartSession.Response> {
        return { url: await this.service.ideSessions.restart(principal, rid) };
    }

    @Get(':rid')
    async get(@CurrentPrincipal() principal: Principal.User, @Param('rid', WorkspaceRidParam) rid: CodeWorkspace.Rid): Promise<API.Get.Response> {
        return { workspace: await this.service.get(principal, rid) };
    }
}
