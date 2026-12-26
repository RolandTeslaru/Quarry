import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { ActionTypeService } from '../action-type.service';

import API = Ontology.API;

const ActionTypeRidParam = new ZodPipe(Ontology.ActionType.Rid);
const ObjectTypeRidParam = new ZodPipe(Ontology.ObjectType.Rid);


// Mirrors Ontology.API.ActionType, and ObjectType.ListActionTypes for an object type's own.
@Controller('ontology')
export class ActionTypeController {

    constructor(private readonly actionTypes: ActionTypeService) {}



    @Post('action-types')
    public create(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.ActionType.Create.Request)) body: API.ActionType.Create.Request,
    ): Promise<API.ActionType.Create.Response> {

        return this.actionTypes.create(principal, body);
    }



    @Post('action-types/list')
    @HttpCode(200)
    public list(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.ActionType.List.Request)) body: API.ActionType.List.Request,
    ): Promise<API.ActionType.List.Response> {

        return this.actionTypes.list(principal, body);
    }



    @Get('action-types/:rid')
    public get(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ActionTypeRidParam) rid: Ontology.ActionType.Rid,
    ): Promise<API.ActionType.Get.Response> {

        return this.actionTypes.get(principal, rid);
    }



    @Put('action-types/:rid')
    public replace(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ActionTypeRidParam) rid: Ontology.ActionType.Rid,
        @Body(new ZodPipe(API.ActionType.Replace.Request)) body: API.ActionType.Replace.Request,
    ): Promise<API.ActionType.Replace.Response> {

        return this.actionTypes.replace(principal, rid, body);
    }



    @Get('object-types/:rid/action-types')
    public listForObjectType(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ObjectTypeRidParam) rid: Ontology.ObjectType.Rid,
    ): Promise<API.ObjectType.ListActionTypes.Response> {

        return this.actionTypes.listForObjectType(principal, rid);
    }
}
