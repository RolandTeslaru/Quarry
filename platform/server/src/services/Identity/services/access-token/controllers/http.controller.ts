import { Body, Controller, Get, Header, Param, Post } from '@nestjs/common';
import { Identity } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';

import API         = Identity.API.AccessToken;
import AccessToken = Identity.AccessToken;



@Controller('me/access-tokens')
export class AccessTokenController {

    public constructor(private readonly identity: IdentityService) {}



    @Post()
    @Header('Cache-Control', 'no-store')
    public create(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Create.Request)) request: API.Create.Request,
    ): Promise<API.Create.Response> {
        return this.identity.accessTokens.create(principal, request);
    }



    @Get()
    public async list(@CurrentPrincipal() principal: Principal.User): Promise<API.List.Response> {
        return {
            accessTokens: await this.identity.accessTokens.list(principal),
        };
    }



    @Post(':rid/revoke')
    public async revoke(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', new ZodPipe(AccessToken.Rid)) rid: AccessToken.Rid,
    ): Promise<API.Revoke.Response> {
        return {
            accessToken: await this.identity.accessTokens.revoke(principal, rid),
        };
    }
}
