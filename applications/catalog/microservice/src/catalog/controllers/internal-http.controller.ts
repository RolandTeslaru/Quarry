import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Catalog } from '@quarry/shared/domain';
import { Internal } from '@quarry/platform-kernel/auth/current-principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { CatalogService } from '../catalog.service';

import API = Catalog.API;

/** System-worker-only (`/api/internal/…`, service token). Mirrors Catalog.API.Internal in @quarry/shared. */
@Internal()
@Controller('internal')
export class CatalogInternalController {

    constructor(private readonly catalog: CatalogService) {}

    @Post('lake-gc')
    @HttpCode(200)
    lakeGc(@Body(new ZodPipe(API.Internal.LakeGc.Request)) body: API.Internal.LakeGc.Request): Promise<API.Internal.LakeGc.Response> {
        return this.catalog.lakeGc(body.staleOpenHours, body.sweepAbortedDays);
    }
}
