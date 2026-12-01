import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { CodeWorkspace } from '@quarry/shared/domain';
import { Internal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { CodeWorkspaceService } from '../code-workspace.service';

import API = CodeWorkspace.API;

/**
 * Internal (`/api/internal/…`, service token): the code workspace worker's session
 * credentials. Mirrors CodeWorkspace.API.Internal in @quarry/shared.
 */
@Internal()
@Controller('internal')
export class CodeWorkspaceInternalController {

    constructor(private readonly service: CodeWorkspaceService) {}

    @Post('code-workspaces/session-credentials')
    @HttpCode(200)
    getSessionCredentials(
        @Body(new ZodPipe(API.Internal.SessionCredentials.Request)) body: API.Internal.SessionCredentials.Request,
    ): Promise<API.Internal.SessionCredentials.Response> {
        // As the user, through their session on this workspace — what audit records as `via`.
        const principal = Principal.delegate(body.userRid, `code-workspace-session:${body.workspaceRid}`);

        return this.service.getSessionCredentials(principal, body.workspaceRid);
    }
}
