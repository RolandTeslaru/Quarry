import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { HolocronService } from '../holocron.service';

import API = Ontology.API.Runtime;

const ObjectTypeRidParam = new ZodPipe(Ontology.ObjectType.Rid);


// `/api/ontology/object-types/…/index-versions` for an index job's runtime, with the job's scoped token. Mirrors
// Ontology.API.Runtime.
@Controller('ontology/object-types')
export class HolocronRuntimeController {

    constructor(private readonly holocron: HolocronService) {}



    @Post(':rid/index-versions/open')
    @HttpCode(200)
    public openIndexVersion(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ObjectTypeRidParam) rid: Ontology.ObjectType.Rid,
    ): Promise<API.OpenIndexVersion.Response> {

        return this.holocron.openIndexVersion(principal, rid);
    }



    @Post(':rid/index-versions/commit')
    @HttpCode(204)
    public async commitIndexVersion(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ObjectTypeRidParam) rid: Ontology.ObjectType.Rid,
        @Body(new ZodPipe(API.CommitIndexVersion.Request)) body: API.CommitIndexVersion.Request,
    ): Promise<void> {

        await this.holocron.commitIndexVersion(principal, rid, body.inputs);
    }



    @Post(':rid/index-versions/abort')
    @HttpCode(204)
    public async abortIndexVersion(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ObjectTypeRidParam) rid: Ontology.ObjectType.Rid,
    ): Promise<void> {

        await this.holocron.abortIndexVersion(principal, rid);
    }
}
