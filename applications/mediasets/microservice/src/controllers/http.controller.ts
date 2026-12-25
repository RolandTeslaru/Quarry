import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Mediaset } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { readUploads } from '@quarry/platform-kernel/http/multipart';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { MediasetService } from '../mediaset.service';

import API = Mediaset.API;

const MediasetRidParam = new ZodPipe(Mediaset.Rid);



@Controller('mediasets')
export class MediasetController {

    public constructor(private readonly service: MediasetService) {}



    @Post()
    public async create(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Create.Request)) body: API.Create.Request,
    ): Promise<API.Create.Response> {
        return { mediaset: await this.service.create(principal, body) };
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
        @Param('rid', MediasetRidParam) rid: Mediaset.Rid,
    ): Promise<API.Get.Response> {
        return { mediaset: await this.service.get(principal, rid) };
    }



    @Post(':rid/open')
    @HttpCode(200)
    public async open(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', MediasetRidParam) rid: Mediaset.Rid,
        @Body(new ZodPipe(API.Open.Request)) body: API.Open.Request,
    ): Promise<API.Open.Response> {
        return this.service.open(principal, rid, body.application);
    }



    @Get(':rid/versions/:sequence')
    public async getVersion(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', MediasetRidParam) rid: Mediaset.Rid,
        @Param('sequence', new ZodPipe(API.GetVersion.Sequence)) sequence: API.GetVersion.Sequence,
    ): Promise<API.GetVersion.Response> {

        const version = await this.service.getVersion(principal, rid, sequence === 'latest' ? undefined : sequence);

        return { version };
    }



    @Post(':rid/items')
    public async upload(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', MediasetRidParam) rid: Mediaset.Rid,
        @Req() request: Request,
    ): Promise<API.Upload.Response> {

        try {
            const { fields, files } = await readUploads(request, API.Upload.Fields);
            const items             = await this.service.upload(principal, rid, files, fields.mode);

            return { items };
        }
        finally {
            // A refusal can arrive before all the parts have been read.
            request.unpipe();
            request.resume();
        }
    }
}
