import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { ActionTypeService } from '../action-type.service';

import API = Ontology.API.ActionType;

const ActionTypeRidParam = new ZodPipe(Ontology.ActionType.Rid);

@Controller('ontology')
export class ActionTypeController {

    public constructor(private readonly actionTypes: ActionTypeService) {}



    @Post('action-types')
    public create(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Create.Request)) body: API.Create.Request,
    ): Promise<API.Create.Response> {

        return this.actionTypes.create(principal, body);
    }



    @Post('action-types/list')
    @HttpCode(200)
    public list(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.List.Request)) body: API.List.Request,
    ): Promise<API.List.Response> {

        return this.actionTypes.list(principal, body);
    }



    @Get('action-types/:rid')
    public get(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ActionTypeRidParam) rid: Ontology.ActionType.Rid,
    ): Promise<API.Get.Response> {

        return this.actionTypes.get(principal, rid);
    }



    @Put('action-types/:rid')
    public replace(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ActionTypeRidParam) rid: Ontology.ActionType.Rid,
        @Body(new ZodPipe(API.Replace.Request)) body: API.Replace.Request,
    ): Promise<API.Replace.Response> {

        return this.actionTypes.replace(principal, rid, body);
    }
}
