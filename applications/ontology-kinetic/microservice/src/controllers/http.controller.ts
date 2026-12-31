import { Body, Controller, Param, Post } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { OntologyKineticService } from '../ontology-kinetic.service';

import API = Ontology.API.ActionType;

const ActionTypeRidParam = new ZodPipe(Ontology.ActionType.Rid);


@Controller('ontology')
export class KineticController {

    public constructor(private readonly kinetic: OntologyKineticService) {}



    @Post('action-types/:rid/execute')
    public executeAction(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', ActionTypeRidParam) rid: Ontology.ActionType.Rid,
        @Body(new ZodPipe(API.Execute.Request)) body: API.Execute.Request,
    ): Promise<API.Execute.Response> {

        return this.kinetic.executeAction(principal, rid, body);
    }
}
