import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { Keychain, MCP } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { KeychainService } from '@quarry/platform-kernel/services/Keychain/keychain.service';

import Tools = Keychain.MCP;



@Injectable()
export class KeychainTools {

    public constructor(private readonly keychain: KeychainService) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_keychain_list_credentials'),
        description:  'Find visible credential names and RIDs by templateId for source creation. Never returns secret values.',
        inputSchema:  Tools.List.Request,
        outputSchema: Tools.List.Response,
        annotations:  { readOnlyHint: true },
    })
    public async list(
        request: Tools.List.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.List.Response> {

        const { templateId } = request;

        const credentials = await this.keychain.list(principal, templateId);
        const page        = MCP.Page.select(credentials, request);

        return {
            credentials: page.items.map(credential => ({
                rid:        credential.rid,
                name:       credential.name,
                templateId: credential.templateId,
            })),
            nextOffset: page.nextOffset,
        };
    }
}
