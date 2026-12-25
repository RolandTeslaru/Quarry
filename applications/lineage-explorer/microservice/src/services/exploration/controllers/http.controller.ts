import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { LineageExplorer } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { ExplorationService } from '../exploration.service';

import API         = LineageExplorer.API.Exploration;
import Exploration = LineageExplorer.Exploration;
const ExplorationRidParam = new ZodPipe(Exploration.Rid);

/** Mirrors LineageExplorer.API.Exploration in @quarry/shared. */
@Controller('lineage-explorer/explorations')
export class ExplorationController {

    constructor(private readonly explorations: ExplorationService) {}

    @Post()
    async create(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Create.Request)) body: API.Create.Request,
    ): Promise<API.Create.Response> {
        return { exploration: await this.explorations.create(principal, body) };
    }

    @Post('list')
    @HttpCode(200)
    async list(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.List.Request)) body: API.List.Request,
    ): Promise<API.List.Response> {
        return this.explorations.list(principal, body);
    }

    /** An app opened the exploration: its graph read now, the open recorded (audit). */
    @Post(':rid/open')
    @HttpCode(200)
    async open(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ExplorationRidParam) rid: Exploration.Rid,
        @Body(new ZodPipe(API.Open.Request)) body: API.Open.Request,
    ): Promise<API.Open.Response> {
        return this.explorations.open(principal, rid, body.application);
    }

    @Put(':rid')
    async save(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ExplorationRidParam) rid: Exploration.Rid,
        @Body(new ZodPipe(API.Save.Request)) body: API.Save.Request,
    ): Promise<API.Save.Response> {
        return { exploration: await this.explorations.save(principal, rid, body) };
    }
}
