import { Controller, Get, Param, Query, StreamableFile } from '@nestjs/common';
import { Mediaset } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { ItemService } from '../item.service';

import API  = Mediaset.API.Item;
import Item = Mediaset.Item;

const ItemRidParam = new ZodPipe(Item.Rid);



@Controller('mediasets')
export class ItemController {

    public constructor(private readonly service: ItemService) {}



    @Get('items/:itemRid')
    public async get(
        @CurrentPrincipal() principal: Principal.User,
        @Param('itemRid', ItemRidParam) itemRid: Item.Rid,
    ): Promise<API.Get.Response> {
        return { item: await this.service.get(principal, itemRid) };
    }



    @Get(':rid/history')
    public async getHistory(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', new ZodPipe(Mediaset.Rid)) rid: Mediaset.Rid,
        @Query(new ZodPipe(API.History.Query)) query: API.History.Query,
    ): Promise<API.History.Response> {
        return { items: await this.service.getHistory(principal, rid, query.logicalPath) };
    }



    @Get('items/:itemRid/content')
    public async download(
        @CurrentPrincipal() principal: Principal.User,
        @Param('itemRid', ItemRidParam) itemRid: Item.Rid,
    ): Promise<StreamableFile> {

        const { item, stream } = await this.service.download(principal, itemRid);

        return new StreamableFile(stream, {
            type:        item.metadata.mimeType,
            length:      item.bytes,
            disposition: `attachment; filename*=UTF-8''${encodeURIComponent(item.logicalPath)}`,
        });
    }
}
