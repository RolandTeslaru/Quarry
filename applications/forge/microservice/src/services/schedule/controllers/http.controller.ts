import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { Forge } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { ScheduleService } from '../schedule.service';

import API = Forge.API.Schedule;
const ScheduleRidParam = new ZodPipe(Forge.Schedule.Rid);

/** `/api/forge/schedules/…`. Mirrors Forge.API.Schedule in @quarry/shared. */
@Controller('forge/schedules')
export class ScheduleController {

    constructor(
        private readonly schedules: ScheduleService,
    ) {}

    @Post()
    public async create(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Create.Request)) body: API.Create.Request,
    ): Promise<API.Create.Response> {
        return { schedule: await this.schedules.create(principal, body) };
    }

    @Get()
    public async list(
        @CurrentPrincipal() principal: Principal.User,
        @Query(new ZodPipe(API.List.Query)) query: API.List.Query,
    ): Promise<API.List.Response> {
        return { schedules: await this.schedules.list(principal, query) };
    }

    @Get(':rid')
    public async get(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ScheduleRidParam) rid: Forge.Schedule.Rid,
    ): Promise<API.Get.Response> {
        return { schedule: await this.schedules.get(principal, rid) };
    }

    @Put(':rid')
    public async replace(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ScheduleRidParam) rid: Forge.Schedule.Rid,
        @Body(new ZodPipe(API.Replace.Request)) body: API.Replace.Request,
    ): Promise<API.Replace.Response> {
        return { schedule: await this.schedules.replace(principal, rid, body) };
    }

    @Post(':rid/pause')
    @HttpCode(200)
    public async pause(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ScheduleRidParam) rid: Forge.Schedule.Rid,
    ): Promise<API.Change.Response> {
        return { schedule: await this.schedules.setPaused(principal, rid, true) };
    }

    @Post(':rid/resume')
    @HttpCode(200)
    public async resume(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ScheduleRidParam) rid: Forge.Schedule.Rid,
    ): Promise<API.Change.Response> {
        return { schedule: await this.schedules.setPaused(principal, rid, false) };
    }

    @Post(':rid/run')
    @HttpCode(200)
    public async run(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ScheduleRidParam) rid: Forge.Schedule.Rid,
    ): Promise<API.Change.Response> {
        return { schedule: await this.schedules.run(principal, rid) };
    }
}
