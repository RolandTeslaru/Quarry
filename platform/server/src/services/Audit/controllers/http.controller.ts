import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import type { z } from 'zod';
import { Audit } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { AuditService } from '@quarry/platform-kernel/services/Audit/audit.service';

import API = Audit.API;

/** Mirrors Audit.API in @quarry/shared. */
@Controller('audit')
export class AuditController {

    constructor(private readonly audit: AuditService) {}

    @Post('recents/list')
    @HttpCode(200)
    async recents(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.AccessEvent.Recents.Request)) body: API.AccessEvent.Recents.Request,
    ): Promise<API.AccessEvent.Recents.Response> {
        return this.audit.recents(principal, body);
    }

    /** Workspace admins only. */
    @Get('events')
    async list(
        @CurrentPrincipal() principal: Principal.User,
        @Query(new ZodPipe(API.AccessEvent.List.Request)) query: z.output<typeof API.AccessEvent.List.Request>,
    ): Promise<API.AccessEvent.List.Response> {
        return { events: await this.audit.list(principal, query) };
    }
}
