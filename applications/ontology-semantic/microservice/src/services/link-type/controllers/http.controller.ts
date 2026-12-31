import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { LinkTypeService } from '../link-type.service';

import API = Ontology.API.LinkType;

const LinkTypeRidParam = new ZodPipe(Ontology.LinkType.Rid);

@Controller('ontology')
export class LinkTypeController {

    public constructor(private readonly linkTypes: LinkTypeService) {}



    @Post('link-types')
    public create(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Create.Request)) body: API.Create.Request,
    ): Promise<API.Create.Response> {

        return this.linkTypes.create(principal, body);
    }



    @Post('link-types/list')
    @HttpCode(200)
    public list(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.List.Request)) body: API.List.Request,
    ): Promise<API.List.Response> {

        return this.linkTypes.list(principal, body);
    }



    @Post('link-types/get-many')
    @HttpCode(200)
    public async getMany(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.GetMany.Request)) body: API.GetMany.Request,
    ): Promise<API.GetMany.Response> {

        const { rids } = body;

        const linkTypes = await this.linkTypes.getMany(principal, rids);

        return { linkTypes };
    }



    @Get('link-types/:rid')
    public get(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', LinkTypeRidParam) rid: Ontology.LinkType.Rid,
    ): Promise<API.Get.Response> {

        return this.linkTypes.get(principal, rid);
    }



    @Put('link-types/:rid')
    public replace(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', LinkTypeRidParam) rid: Ontology.LinkType.Rid,
        @Body(new ZodPipe(API.Replace.Request)) body: API.Replace.Request,
    ): Promise<API.Replace.Response> {

        return this.linkTypes.replace(principal, rid, body);
    }
}
