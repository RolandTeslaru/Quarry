import { randomBytes } from 'node:crypto';
import { createParamDecorator, type ExecutionContext, NotFoundException } from '@nestjs/common';
import { McpExecutionContext } from '@nestjs/mcp';
import { Foundations, MCP } from '@quarry/shared/domain';
import { getCurrentPrincipal } from '../../auth/current-principal';
import type { Principal } from '../../auth/principal';
import { sharedRedis } from '../redis';

const LIFETIME_SECONDS = MCP.Handle.LIFETIME_MINUTES * 60;



export async function issueHandle<Rid extends Foundations.Rid>(
    principal: Principal.User,
    rid:       Rid,
): Promise<MCP.Handle<Rid>> {

    const handle = randomBytes(9).toString('base64url') as MCP.Handle<Rid>;

    await sharedRedis().set(getKey(principal, handle), rid, 'EX', LIFETIME_SECONDS);

    return handle;
}



export function ResolveHandle(types: string | readonly string[]): ParameterDecorator {

    const schema = Foundations.Rid.ofTypes(typeof types === 'string' ? [types] : types);

    return createParamDecorator(async (_data: unknown, context: ExecutionContext) => {

        const principal  = getCurrentPrincipal(context);
        const { handle } = McpExecutionContext.create(context).getInput<{ handle: string }>();

        const rid      = await sharedRedis().get(getKey(principal, handle));
        const resolved = schema.safeParse(rid);

        if (!resolved.success)
            throw new NotFoundException('Unknown, expired or incompatible handle. Open the resource again.');

        return resolved.data;
    })();
}



function getKey(principal: Principal.User, handle: string): string {
    return `quarry:mcp:${principal.userRid}:${handle}`;
}
