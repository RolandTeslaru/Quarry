import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { type Holocron, Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { HolocronService } from '../holocron.service';

const ObjectTypeRidParam = new ZodPipe(Ontology.ObjectType.Rid);


// `/api/ontology/object-types/…/indexation` for users. Mirrors Holocron.API.Indexation.
@Controller('ontology/object-types')
export class HolocronController {

    public constructor(private readonly holocron: HolocronService) {}



    @Get(':rid/indexation')
    public async getIndexation(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ObjectTypeRidParam) rid: Ontology.ObjectType.Rid,
    ): Promise<Holocron.API.Indexation.Get.Response> {

        const pipeline = await this.holocron.objectType.getPipeline(principal, rid);

        return { pipeline };
    }



    // Accepted: the build is started, not finished.
    @Post(':rid/indexation')
    @HttpCode(202)
    public async startIndexation(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ObjectTypeRidParam) rid: Ontology.ObjectType.Rid,
    ): Promise<void> {

        await this.holocron.objectType.startIndexation(principal, rid);
    }
}
