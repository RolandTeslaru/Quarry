import { Controller, Get, Header, Param, Query, Req, Res, StreamableFile } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Mediaset } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { ThumbnailService } from '../thumbnail.service';

import API = Mediaset.API.Item;



@Controller('mediasets/items')
export class ThumbnailController {

    public constructor(private readonly service: ThumbnailService) {}



    @Get(':itemRid/page-count')
    public async getPageCount(
        @CurrentPrincipal() principal: Principal.User,
        @Param('itemRid', new ZodPipe(Mediaset.Item.Rid)) itemRid: Mediaset.Item.Rid,
    ): Promise<API.GetPageCount.Response> {
        return { count: await this.service.getPageCount(principal, itemRid) };
    }



    @Get(':itemRid/thumbnail')
    @Header('Cache-Control', 'private, no-cache')
    @Header('Vary', 'Authorization')
    public async get(
        @CurrentPrincipal() principal: Principal.User,
        @Param('itemRid', new ZodPipe(Mediaset.Item.Rid)) itemRid: Mediaset.Item.Rid,
        @Query(new ZodPipe(API.GetThumbnail.Query)) query: API.GetThumbnail.Query,
        @Req() request: Request,
        @Res({ passthrough: true }) response: Response,
    ): Promise<StreamableFile | void> {

        const thumbnail = await this.service.get(principal, itemRid, query.size, query.page);

        if (!thumbnail) {
            response.status(204);
            return;
        }

        response.setHeader('ETag', thumbnail.etag);

        if (request.fresh) {
            response.status(304);
            return;
        }

        const stream = await thumbnail.read();

        if (!stream) {
            response.status(204);
            return;
        }

        return new StreamableFile(stream, { type: Mediaset.Thumbnail.MIME_TYPE });
    }
}
