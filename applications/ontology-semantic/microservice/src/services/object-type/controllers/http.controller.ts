import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { ObjectTypeService } from '../object-type.service';

import API = Ontology.API.ObjectType;
const ObjectTypeRidParam = new ZodPipe(Ontology.ObjectType.Rid);

@Controller('ontology/object-types')
export class ObjectTypeController {

    public constructor(private readonly objectTypes: ObjectTypeService) {}



    @Post()
    public async create(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Create.Request)) body: API.Create.Request,
    ): Promise<API.Create.Response> {
        return this.objectTypes.create(principal, body);
    }



    @Post('list')
    @HttpCode(200)
    public async list(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.List.Request)) body: API.List.Request,
    ): Promise<API.List.Response> {
        return this.objectTypes.list(principal, body);
    }



    @Post('neighbors')
    @HttpCode(200)
    public getNeighbors(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.GetNeighbors.Request)) body: API.GetNeighbors.Request,
    ): Promise<API.GetNeighbors.Response> {
        return this.objectTypes.getNeighbors(principal, body);
    }



    // A POST: the RIDs are a body, not a query string.
    @Post('meta/get-many')
    public async getMetas(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Meta.GetMany.Request)) body: API.Meta.GetMany.Request,
    ): Promise<API.Meta.GetMany.Response> {
        return this.objectTypes.getMetas(principal, body.rids);
    }



    @Get(':rid')
    public async get(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ObjectTypeRidParam) rid: Ontology.ObjectType.Rid,
    ): Promise<API.Get.Response> {
        return this.objectTypes.get(principal, rid);
    }



    @Put(':rid')
    public async replace(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ObjectTypeRidParam) rid: Ontology.ObjectType.Rid,
        @Body(new ZodPipe(API.Replace.Request)) body: API.Replace.Request,
    ): Promise<API.Replace.Response> {
        return this.objectTypes.replace(principal, rid, body);
    }



    @Post(':rid/retry-initialization')
    @HttpCode(202)
    public async retryInitialization(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ObjectTypeRidParam) rid: Ontology.ObjectType.Rid,
    ): Promise<API.RetryInitialization.Response> {
        return this.objectTypes.retryInitialization(principal, rid);
    }
}
