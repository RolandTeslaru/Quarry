import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { OntologySemanticService } from '../ontology-semantic.service';

import API = Ontology.API;

@Controller('ontology')
export class OntologySemanticController {

    public constructor(private readonly ontology: OntologySemanticService) {}



    @Post('view')
    @HttpCode(200)
    public getView(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.GetView.Request)) body: API.GetView.Request,
    ): Promise<API.GetView.Response> {
        return this.ontology.getView(principal, body);
    }
}
