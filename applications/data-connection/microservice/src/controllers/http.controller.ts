import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import type { z } from 'zod';
import { DataConnection } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { DataConnectionService } from '../data-connection.service';

import API    = DataConnection.API;
import Source = DataConnection.Source;
import Sync   = DataConnection.Sync;

const SourceRidParam = new ZodPipe(Source.Rid);
const SyncRidParam   = new ZodPipe(Sync.Rid);

/** `/api/data-connection/sources/…` for people: sources, their syncs and probes. Mirrors API.Source and .Sync. */
@Controller('data-connection/sources')
export class DataConnectionController {

    constructor(private readonly dataConnection: DataConnectionService) {}

    @Post()
    public async create(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Source.Create.Request)) body: API.Source.Create.Request,
    ): Promise<API.Source.Create.Response> {
        return { source: await this.dataConnection.sources.create(principal, body) };
    }



    @Post('list')
    @HttpCode(200)
    public async list(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Source.List.Request)) body: API.Source.List.Request,
    ): Promise<API.Source.List.Response> {
        return this.dataConnection.sources.list(principal, body);
    }



    // Declared before :rid, so "definitions" isn't read as a RID.
    @Get('definitions')
    public definitions(): API.Source.ListDefinitions.Response {
        return { definitions: this.dataConnection.sources.definitions() };
    }



    // The open recorded (audit).
    @Post(':rid/open')
    @HttpCode(200)
    public async open(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', SourceRidParam) rid: Source.Rid,
        @Body(new ZodPipe(API.Source.Open.Request)) body: API.Source.Open.Request,
    ): Promise<API.Source.Open.Response> {
        return { source: await this.dataConnection.sources.open(principal, rid, body.application) };
    }



    @Get(':rid')
    public async get(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', SourceRidParam) rid: Source.Rid,
    ): Promise<API.Source.Get.Response> {
        return { source: await this.dataConnection.sources.get(principal, rid) };
    }



    // A refusal is an answer (`ok: false`), not an error.
    @Post(':rid/test')
    @HttpCode(200)
    public async test(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', SourceRidParam) rid: Source.Rid,
    ): Promise<API.Source.Test.Response> {
        return this.dataConnection.probes.test(principal, rid);
    }



    @Get(':rid/explore')
    public async explore(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', SourceRidParam) rid: Source.Rid,
    ): Promise<API.Source.Explore.Response> {
        return this.dataConnection.probes.explore(principal, rid);
    }



    @Get(':rid/files')
    public async browse(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', SourceRidParam) rid: Source.Rid,
        @Query(new ZodPipe(API.Source.Browse.Query)) query: z.output<typeof API.Source.Browse.Query>,
    ): Promise<API.Source.Browse.Response> {
        return this.dataConnection.probes.browse(principal, rid, query.prefix);
    }



    @Get(':rid/tables/:schema/:table/preview')
    public async previewTable(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', SourceRidParam) rid: Source.Rid,
        @Param('schema') schema: string,
        @Param('table') table: string,
        @Query(new ZodPipe(API.Source.PreviewTable.Query)) query: z.output<typeof API.Source.PreviewTable.Query>,
    ): Promise<API.Source.PreviewTable.Response> {
        return this.dataConnection.probes.previewTable(principal, rid, { schema, name: table }, query.limit);
    }



    @Get(':rid/syncs')
    public async listSyncs(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', SourceRidParam) rid: Source.Rid,
    ): Promise<API.Sync.List.Response> {
        return { syncs: await this.dataConnection.syncs.list(principal, rid) };
    }



    @Post(':rid/syncs')
    public async createSync(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', SourceRidParam) rid: Source.Rid,
        @Body(new ZodPipe(API.Sync.Create.Request)) body: API.Sync.Create.Request,
    ): Promise<API.Sync.Create.Response> {
        return { sync: await this.dataConnection.syncs.create(principal, rid, body) };
    }



    @Delete(':rid/syncs/:syncRid')
    @HttpCode(204)
    public async deleteSync(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', SourceRidParam) rid: Source.Rid,
        @Param('syncRid', SyncRidParam) syncRid: Sync.Rid,
    ): Promise<void> {
        await this.dataConnection.syncs.delete(principal, rid, syncRid);
    }
}
