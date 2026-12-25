import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Library } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { FolderService } from '@quarry/platform-kernel/services/Library/services/folder/folder.service';
import { ProjectService } from '@quarry/platform-kernel/services/Library/services/project/project.service';
import { TrashService } from '@quarry/platform-kernel/services/Library/services/trash/trash.service';

import API = Library.API;
const RidParam = new ZodPipe(Library.Resource.Rid);
const FlagParam = new ZodPipe(Library.Resource.Flag);

/** Mirrors Library.API in @quarry/shared. */
@Controller()
export class LibraryController {

    constructor(
        private readonly library:      LibraryService,
        private readonly projects:     ProjectService,
        private readonly folders:      FolderService,
        private readonly trashService: TrashService,
    ) {}

    @Get('projects')
    async listProjects(@CurrentPrincipal() principal: Principal.User): Promise<API.Project.List.Response> {
        return { projects: await this.projects.list(principal) };
    }

    @Post('projects')
    async createProject(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Project.Create.Request)) body: API.Project.Create.Request,
    ): Promise<API.Project.Create.Response> {
        return { project: await this.projects.create(principal, body) };
    }

    /** Before `resources/:rid`, which would take "by-path" for a RID. */
    @Get('resources/by-path')
    async getByPath(
        @CurrentPrincipal() principal: Principal.User,
        @Query(new ZodPipe(API.Resource.GetByPath.Request)) query: API.Resource.GetByPath.Request,
    ): Promise<API.Resource.GetByPath.Response> {
        return { resource: await this.library.getByPath(principal, query.path) };
    }

    @Post('resources/by-rid')
    @HttpCode(200)
    async getMany(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Resource.GetMany.Request)) body: API.Resource.GetMany.Request,
    ): Promise<API.Resource.GetMany.Response> {
        return { resources: await this.library.getMany(principal, body.rids) };
    }

    /** Before `resources/:rid`, which would take "trash" for a RID. */
    @Get('resources/trash')
    async listTrash(
        @CurrentPrincipal() principal: Principal.User,
        @Query(new ZodPipe(API.Resource.ListTrash.Request)) query: API.Resource.ListTrash.Request,
    ): Promise<API.Resource.ListTrash.Response> {
        return this.trashService.list(principal, query);
    }

    @Get('resources/:rid')
    async get(@CurrentPrincipal() principal: Principal.User, @Param('rid', RidParam) rid: Library.Resource.Rid): Promise<API.Resource.Get.Response> {
        return { resource: await this.library.get(principal, rid) };
    }

    @Get('resources/:rid/lineage/upstream')
    async getUpstream(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', RidParam) rid: Library.Resource.Rid,
        @Query(new ZodPipe(API.Lineage.Get.Request)) query: API.Lineage.Get.Request,
    ): Promise<API.Lineage.Get.Response> {
        const { branch, ...walk } = query;

        return this.library.lineage.getUpstream(principal, rid, branch, walk);
    }

    @Get('resources/:rid/lineage/downstream')
    async getDownstream(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', RidParam) rid: Library.Resource.Rid,
        @Query(new ZodPipe(API.Lineage.Get.Request)) query: API.Lineage.Get.Request,
    ): Promise<API.Lineage.Get.Response> {
        const { branch, ...walk } = query;

        return this.library.lineage.getDownstream(principal, rid, branch, walk);
    }

    @Post('resources/lineage/graph')
    @HttpCode(200)
    async getLineageGraph(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Lineage.GetGraph.Request)) body: API.Lineage.GetGraph.Request,
    ): Promise<API.Lineage.GetGraph.Response> {
        return this.library.lineage.getGraph(principal, body.rids, body.branch);
    }

    @Get('resources/lineage/branches')
    async getLineageBranches(@CurrentPrincipal() principal: Principal.User): Promise<API.Lineage.GetBranches.Response> {
        return { branches: await this.library.lineage.getBranches(principal) };
    }

    /** An app opened the resource's page: the resource, the open recorded (audit). */
    @Post('resources/:rid/open')
    @HttpCode(200)
    async open(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', RidParam) rid: Library.Resource.Rid,
        @Body(new ZodPipe(API.Resource.Open.Request)) body: API.Resource.Open.Request,
    ): Promise<API.Resource.Open.Response> {
        return { resource: await this.library.open(principal, rid, body.application) };
    }

    @Get('resources/:rid/path')
    async path(@CurrentPrincipal() principal: Principal.User, @Param('rid', RidParam) rid: Library.Resource.Rid): Promise<API.Resource.Path.Response> {
        return { path: await this.library.path(principal, rid) };
    }

    @Get('resources/:rid/children')
    async listChildren(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', RidParam) rid: Library.Resource.Rid,
        @Query(new ZodPipe(API.Resource.ListChildren.Request)) query: API.Resource.ListChildren.Request,
    ): Promise<API.Resource.ListChildren.Response> {
        return this.library.listChildren(principal, rid, query);
    }

    @Put('resources/:rid/flags/:flag')
    async setFlag(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', RidParam) rid: Library.Resource.Rid,
        @Param('flag', FlagParam) flag: Library.Resource.Flag,
    ): Promise<void> {
        await this.library.setFlag(principal, rid, flag, true);
    }

    @Delete('resources/:rid/flags/:flag')
    async clearFlag(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', RidParam) rid: Library.Resource.Rid,
        @Param('flag', FlagParam) flag: Library.Resource.Flag,
    ): Promise<void> {
        await this.library.setFlag(principal, rid, flag, false);
    }

    @Post('folders')
    async createFolder(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Folder.Create.Request)) body: API.Folder.Create.Request,
    ): Promise<API.Folder.Create.Response> {
        return { folder: await this.folders.create(principal, body) };
    }

    @Patch('resources/:rid/name')
    async rename(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', RidParam) rid: Library.Resource.Rid,
        @Body(new ZodPipe(API.Resource.Rename.Request)) body: API.Resource.Rename.Request,
    ): Promise<void> {
        await this.library.rename(principal, rid, body.name);
    }

    @Post('resources/:rid/move')
    async move(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', RidParam) rid: Library.Resource.Rid,
        @Body(new ZodPipe(API.Resource.Move.Request)) body: API.Resource.Move.Request,
    ): Promise<void> {
        await this.library.move(principal, rid, body.parentRid);
    }

    @Post('resources/:rid/trash')
    async trash(@CurrentPrincipal() principal: Principal.User, @Param('rid', RidParam) rid: Library.Resource.Rid): Promise<void> {
        await this.trashService.trash(principal, rid);
    }

    @Post('resources/restore')
    async restore(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Resource.Restore.Request)) body: API.Resource.Restore.Request,
    ): Promise<void> {
        await this.trashService.restore(principal, body.rids);
    }

    @Post('resources/impact')
    @HttpCode(200)
    async getImpact(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Resource.Impact.Request)) body: API.Resource.Impact.Request,
    ): Promise<API.Resource.Impact.Response> {
        return this.trashService.getImpact(principal, body.rids);
    }

    @Post('resources/purge')
    async purge(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Resource.Purge.Request)) body: API.Resource.Purge.Request,
    ): Promise<void> {
        await this.trashService.purgeMany(principal, body.rids);
    }
}
