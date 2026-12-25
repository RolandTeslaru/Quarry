import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ObjectExplorer } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { ObjectExplorerService } from '../object-explorer.service';

import API         = ObjectExplorer.API.Exploration;
import Exploration = ObjectExplorer.Exploration;

const ExplorationRidParam = new ZodPipe(Exploration.Rid);

@Controller('object-explorer/explorations')
export class ObjectExplorerController {

    constructor(private readonly service: ObjectExplorerService) {}



    @Post()
    public async create(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Create.Request)) body: API.Create.Request,
    ): Promise<API.Create.Response> {
        return { exploration: await this.service.create(principal, body) };
    }



    @Post('list')
    @HttpCode(200)
    public async list(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.List.Request)) body: API.List.Request,
    ): Promise<API.List.Response> {
        return this.service.list(principal, body);
    }



    @Get(':rid')
    public async get(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ExplorationRidParam) rid: Exploration.Rid,
    ): Promise<API.Get.Response> {
        return { exploration: await this.service.get(principal, rid) };
    }



    @Post(':rid/open')
    @HttpCode(200)
    public async open(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ExplorationRidParam) rid: Exploration.Rid,
        @Body(new ZodPipe(API.Open.Request)) body: API.Open.Request,
    ): Promise<API.Open.Response> {
        return { exploration: await this.service.open(principal, rid, body.application) };
    }
}
