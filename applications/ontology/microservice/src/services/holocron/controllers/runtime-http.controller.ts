import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { Holocron, Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { HolocronService } from '../holocron.service';

import API = Holocron.API.Generation;

const ObjectTypeRidParam = new ZodPipe(Ontology.ObjectType.Rid);


// `/api/ontology/object-types/…/generations` for a generation job's runtime, with the job's scoped token. Mirrors
// Holocron.API.Generation.
@Controller('ontology/object-types')
export class HolocronRuntimeController {

    constructor(private readonly holocron: HolocronService) {}



    @Post(':rid/generations/open')
    @HttpCode(200)
    public openGeneration(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ObjectTypeRidParam) rid: Ontology.ObjectType.Rid,
    ): Promise<API.Open.Response> {

        return this.holocron.objectType.openGeneration(principal, rid);
    }



    @Post(':rid/generations/commit')
    @HttpCode(204)
    public async commitGeneration(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ObjectTypeRidParam) rid: Ontology.ObjectType.Rid,
        @Body(new ZodPipe(API.Commit.Request)) body: API.Commit.Request,
    ): Promise<void> {

        await this.holocron.objectType.commitGeneration(principal, rid, body);
    }



    @Post(':rid/generations/abort')
    @HttpCode(204)
    public async abortGeneration(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ObjectTypeRidParam) rid: Ontology.ObjectType.Rid,
        @Body(new ZodPipe(API.Abort.Request)) body: API.Abort.Request,
    ): Promise<void> {

        await this.holocron.objectType.abortGeneration(principal, rid, body.lease);
    }
}
