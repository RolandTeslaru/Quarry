import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { Constellation } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { ConstellationService } from '../constellation.service';

import API = Constellation.API;

const ConstellationRidParam = new ZodPipe(Constellation.Rid);

@Controller('constellations')
export class ConstellationController {

    constructor(private readonly service: ConstellationService) {}



    @Post()
    public async create(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Create.Request)) body: API.Create.Request,
    ): Promise<API.Create.Response> {
        return { constellation: await this.service.create(principal, body) };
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
        @Param('rid', ConstellationRidParam) rid: Constellation.Rid,
    ): Promise<API.Get.Response> {
        return { constellation: await this.service.get(principal, rid) };
    }



    @Post(':rid/open')
    @HttpCode(200)
    public async open(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ConstellationRidParam) rid: Constellation.Rid,
        @Body(new ZodPipe(API.Open.Request)) body: API.Open.Request,
    ): Promise<API.Open.Response> {
        return { constellation: await this.service.open(principal, rid, body.application) };
    }



    @Put(':rid')
    public async save(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ConstellationRidParam) rid: Constellation.Rid,
        @Body(new ZodPipe(API.Save.Request)) body: API.Save.Request,
    ): Promise<API.Save.Response> {
        return { constellation: await this.service.save(principal, rid, body) };
    }
}
