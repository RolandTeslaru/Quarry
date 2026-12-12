import {
    Injectable,
    UnauthorizedException,
    type CanActivate,
    type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { McpContextType } from '@nestjs/mcp';
import type { Request } from 'express';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';
import { getCurrentPrincipal, PUBLIC } from './current-principal';

/** Authentication: a member's token on every route but the public ones (IdentityService.verifyUserToken). */
@Injectable()
export class AuthGuard implements CanActivate {

    public constructor(
        private readonly reflector: Reflector,
        private readonly identity:  IdentityService,
    ) {}



    public async canActivate(context: ExecutionContext): Promise<boolean> {

        // Nest runs the guard twice for tools. The enclosing HTTP request already authenticated the caller.
        if (context.getType<McpContextType>() === 'mcp') {
            getCurrentPrincipal(context);

            return true;
        }

        if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [context.getHandler(), context.getClass()]))
            return true;

        const request = context.switchToHttp().getRequest<Request>();
        const [scheme, token] = request.headers.authorization?.split(' ') ?? [];

        if (scheme !== 'Bearer' || !token)
            throw new UnauthorizedException('No token');

        request.principal = await this.identity.verifyUserToken(token);

        return true;
    }
}
