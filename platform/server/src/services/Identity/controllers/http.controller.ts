import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Identity } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';

import API = Identity.API;

/** Mirrors Identity.API.Me / Identity.API.Users / Identity.API.Groups in @quarry/shared. */
@Controller()
export class IdentityController {

    constructor(private readonly identity: IdentityService) {}

    @Get('me')
    async getMe(@CurrentPrincipal() principal: Principal.User): Promise<API.Me.Get.Response> {
        return { user: await this.identity.me(principal) };
    }

    @Get('users')
    async getAllUsers(@CurrentPrincipal() principal: Principal.User): Promise<API.Users.GetAll.Response> {
        return { users: await this.identity.getAllUsers(principal) };
    }

    @Post('users/list')
    @HttpCode(200)
    async listUsers(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Users.List.Request)) body: API.Users.List.Request,
    ): Promise<API.Users.List.Response> {
        return this.identity.listUsers(principal, body);
    }

    @Get('groups')
    async listGroups(@CurrentPrincipal() principal: Principal.User): Promise<API.Groups.List.Response> {
        return { groups: await this.identity.listGroups(principal) };
    }
}
