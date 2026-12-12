import { randomBytes } from 'node:crypto';
import { createParamDecorator, type ExecutionContext, NotFoundException } from '@nestjs/common';
import { McpExecutionContext } from '@nestjs/mcp';
import { z } from 'zod';
import { Foundations, MCP } from '@quarry/shared/domain';
import { getCurrentPrincipal } from '../../auth/current-principal';
import type { Principal } from '../../auth/principal';
import { sharedRedis } from '../redis';

const LIFETIME_SECONDS = MCP.Handle.LIFETIME_MINUTES * 60;



export async function issueHandle<Rid extends Foundations.Rid>(
    principal: Principal.User,
    rid:       Rid,
    state?:    object,
): Promise<MCP.Handle<Rid>> {

    const handle = randomBytes(9).toString('base64url') as MCP.Handle<Rid>;
    const value  = JSON.stringify({
        ...state,
        rid,
    });

    await sharedRedis().set(getKey(principal, handle), value, 'EX', LIFETIME_SECONDS);

    return handle;
}



export function ResolveHandle(
    target: string | readonly string[] | z.ZodType<{ rid: Foundations.Rid }>,
): ParameterDecorator {

    let schema: z.ZodType;

    if (target instanceof z.ZodType) {
        schema = target;
    } else {
        const types = typeof target === 'string' ? [target] : target;

        schema = z.object({ rid: Foundations.Rid.ofTypes(types) }).transform(state => state.rid);
    }

    return createParamDecorator(async (_data: unknown, context: ExecutionContext) => {

        const principal  = getCurrentPrincipal(context);
        const { handle } = McpExecutionContext.create(context).getInput<{ handle: string }>();

        const value = await sharedRedis().get(getKey(principal, handle));

        // Handles issued before version selection contain a bare RID until they expire.
        const state: unknown = value?.startsWith('{') ? JSON.parse(value) : { rid: value };
        const resolved = schema.safeParse(state);

        if (!resolved.success)
            throw new NotFoundException('Unknown, expired or incompatible handle. Open the resource again.');

        return resolved.data;
    })();
}



function getKey(principal: Principal.User, handle: string): string {
    return `quarry:mcp:${principal.userRid}:${handle}`;
}
