import {
    Injectable,
    UnauthorizedException,
    type CanActivate,
    type ExecutionContext,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { requireEnv } from '@quarry/platform-kernel/db/table';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';
import { FORGE_AGENT, INTERNAL, OS_ENVIRONMENT_NODE, PUBLIC } from './current-principal';

/**
 * Authentication: the service token on /internal endpoints, the ForgeAgent token
 * on /forge-agent endpoints, the node token on OS Environment's node endpoints, a member's token everywhere else
 * (IdentityService.verifyUserToken).
 */
@Injectable()
export class AuthGuard implements CanActivate {

    constructor(
        private readonly reflector: Reflector,
        private readonly identity:  IdentityService,
    ) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [context.getHandler(), context.getClass()]))
            return true;

        const request = context.switchToHttp().getRequest<Request>();
        const [scheme, token] = request.headers.authorization?.split(' ') ?? [];

        if (scheme !== 'Bearer' || !token)
            throw new UnauthorizedException('No token');

        // Worker endpoints: the service token only. A user's JWT never opens them, and the token opens nothing else.
        if (this.reflector.getAllAndOverride<boolean>(INTERNAL, [context.getHandler(), context.getClass()])) {
            if (!this.isToken(token, 'QUARRY_INTERNAL_TOKEN'))
                throw new UnauthorizedException('Invalid service token');

            return true;
        }

        // ForgeAgent endpoints: the ForgeAgent token only, which opens nothing else.
        if (this.reflector.getAllAndOverride<boolean>(FORGE_AGENT, [context.getHandler(), context.getClass()])) {
            if (!this.isToken(token, 'FORGE_AGENT_TOKEN'))
                throw new UnauthorizedException('Invalid ForgeAgent token');

            return true;
        }

        // OS Environment node endpoints: the node token only, which opens nothing else.
        if (this.reflector.getAllAndOverride<boolean>(OS_ENVIRONMENT_NODE, [context.getHandler(), context.getClass()])) {
            if (!this.isToken(token, 'OS_ENVIRONMENT_NODE_TOKEN'))
                throw new UnauthorizedException('Invalid node token');

            return true;
        }

        request.principal = await this.identity.verifyUserToken(token);

        return true;
    }

    private isToken(token: string, name: 'QUARRY_INTERNAL_TOKEN' | 'FORGE_AGENT_TOKEN' | 'OS_ENVIRONMENT_NODE_TOKEN'): boolean {
        const expected = Buffer.from(requireEnv(name));
        const given = Buffer.from(token);

        return given.length === expected.length && timingSafeEqual(given, expected);
    }
}
