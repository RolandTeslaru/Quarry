import { Body, Controller, Param, Post } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { KineticService } from '../kinetic.service';

import API = Ontology.API.Kinetic;

const ActionTypeRidParam = new ZodPipe(Ontology.ActionType.Rid);


// Mirrors Ontology.API.Kinetic.
@Controller('ontology')
export class KineticController {

    constructor(private readonly kinetic: KineticService) {}



    @Post('action-types/:rid/execute')
    public executeAction(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ActionTypeRidParam) rid: Ontology.ActionType.Rid,
        @Body(new ZodPipe(API.ExecuteAction.Request)) body: API.ExecuteAction.Request,
    ): Promise<API.ExecuteAction.Response> {

        return this.kinetic.executeAction(principal, rid, body);
    }
}
