import { createParamDecorator, InternalServerErrorException, SetMetadata, type ExecutionContext } from '@nestjs/common';
import { McpExecutionContext, type McpContextType } from '@nestjs/mcp';
import type { Request } from 'express';
import type { Principal } from './principal';

export function getCurrentPrincipal(context: ExecutionContext): Principal.User {

    const request = context.getType<McpContextType>() === 'mcp'
        ? McpExecutionContext.create(context).getRequest<Request>()
        : context.switchToHttp().getRequest<Request>();

    const principal = request?.principal;

    if (!principal)
        throw new InternalServerErrorException('No principal — is the route @Public()?');

    return principal;
}



export const CurrentPrincipal = createParamDecorator((_data: unknown, context: ExecutionContext) =>
    getCurrentPrincipal(context),
);

export const PUBLIC = Symbol.for('quarry.auth.public');

/** Skips AuthGuard for this route or controller. */
export const Public = () => SetMetadata(PUBLIC, true);

