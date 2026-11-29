import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { DataConnection } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { DataConnectionService } from '../data-connection.service';

import API = DataConnection.API;
const SourceRidParam = new ZodPipe(DataConnection.Source.Rid);

/** `/api/data-connection/sources/…` for people: sources and their syncs. Mirrors DataConnection.API.Source and .Sync in @quarry/shared. */
@Controller('data-connection/sources')
export class DataConnectionController {

    constructor(private readonly dataConnection: DataConnectionService) {}

    @Post()
    async create(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Source.Create.Request)) body: API.Source.Create.Request,
    ): Promise<API.Source.Create.Response> {
        return { source: await this.dataConnection.sources.create(principal, body) };
    }

    @Get()
    async list(@CurrentPrincipal() principal: Principal.User): Promise<API.Source.List.Response> {
        return { sources: await this.dataConnection.sources.list(principal) };
    }

    /** The source types this deployment supports, with their config forms. Declared before :rid so "definitions" isn't read as a RID. */
    @Get('definitions')
    definitions(): API.Source.ListDefinitions.Response {
        return { definitions: this.dataConnection.sources.definitions() };
    }

    /** An app opened the source's page: the source, the open recorded (audit). */
    @Post(':rid/open')
    @HttpCode(200)
    async open(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', SourceRidParam) rid: DataConnection.Source.Rid,
        @Body(new ZodPipe(API.Source.Open.Request)) body: API.Source.Open.Request,
    ): Promise<API.Source.Open.Response> {
        return { source: await this.dataConnection.sources.open(principal, rid, body.application) };
    }

    @Get(':rid')
    async get(@CurrentPrincipal() principal: Principal.User, @Param('rid', SourceRidParam) rid: DataConnection.Source.Rid): Promise<API.Source.Get.Response> {
        return { source: await this.dataConnection.sources.get(principal, rid) };
    }

    @Get(':rid/syncs')
    async listSyncs(@CurrentPrincipal() principal: Principal.User, @Param('rid', SourceRidParam) rid: DataConnection.Source.Rid): Promise<API.Sync.List.Response> {
        return { syncs: await this.dataConnection.syncs.list(principal, rid) };
    }

    @Post(':rid/syncs')
    async createSync(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', SourceRidParam) rid: DataConnection.Source.Rid,
        @Body(new ZodPipe(API.Sync.Create.Request)) body: API.Sync.Create.Request,
    ): Promise<API.Sync.Create.Response> {
        return { sync: await this.dataConnection.syncs.create(principal, rid, body) };
    }
}
