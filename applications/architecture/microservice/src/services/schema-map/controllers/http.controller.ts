import { Controller, Get } from '@nestjs/common';
import { Architecture } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { SchemaMapService } from '../schema-map.service';

import API = Architecture.API;

/** Mirrors Architecture.API.SchemaMap in @quarry/shared. */
@Controller('architecture/schema-map')
export class SchemaMapController {

    constructor(private readonly schemaMap: SchemaMapService) {}

    @Get()
    async get(@CurrentPrincipal() principal: Principal.User): Promise<API.SchemaMap.Get.Response> {
        return { schemaMap: await this.schemaMap.get(principal) };
    }
}
