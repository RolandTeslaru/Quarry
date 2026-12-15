import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { MCP, Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { ActionTypeService } from '../action-type.service';

import Tools = Ontology.MCP.ActionType;



@Injectable()
export class ActionTypeTools {

    public constructor(
        private readonly actionTypes: ActionTypeService,
        private readonly library:     LibraryService,
    ) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_ontology_list_action_types'),
        description:  'List actions and effects across projects or for a single object type.',
        inputSchema:  Tools.List.Request,
        outputSchema: Tools.List.Response,
        annotations:  { readOnlyHint: true },
    })
    public async list(
        request: Tools.List.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.List.Response> {

        const { objectTypeRid } = request;

        const { actionTypes } = objectTypeRid
            ? await this.actionTypes.listForObjectType(principal, objectTypeRid)
            : await this.actionTypes.list(principal);

        const { items, nextOffset } = MCP.Page.select(actionTypes, request);

        return {
            actionTypes: items.map(type => ({
                rid:            type.rid,
                name:           type.name,
                apiName:        type.apiName,
                objectTypeRids: Ontology.ActionType.getObjectTypeRids(type),
                effects:        type.effects.map(effect => effect.kind),
            })),
            nextOffset,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_ontology_get_action_type'),
        description:  'Inspect parameters, ordered effects and mappings before executing or replacing an action type.',
        inputSchema:  Tools.Get.Request,
        outputSchema: Tools.Get.Response,
        annotations:  { readOnlyHint: true },
    })
    public async get(
        request: Tools.Get.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Get.Response> {

        const { reference } = request;

        const rid = await this.library.resolveReference(principal, reference, Ontology.ActionType.Rid);
        const { actionType } = await this.actionTypes.get(principal, rid);

        return {
            rid,
            name:        actionType.name,
            description: actionType.description,
            definition:  {
                apiName:    actionType.apiName,
                ui:         actionType.ui,
                parameters: actionType.parameters,
                effects:    actionType.effects,
            },
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_ontology_create_action_type'),
        description:  'Define an action’s parameters and ordered effects. Parameters and mappings use camelCase keys. '
                    + 'This saves the definition without executing it.',
        inputSchema:  Tools.Create,
        outputSchema: Tools.Saved,
        annotations:  { destructiveHint: false },
    })
    public async create(
        request: Tools.Create,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Saved> {

        const { actionType } = await this.actionTypes.create(principal, request);

        return { rid: actionType.rid };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_ontology_replace_action_type'),
        description:  'Edit and submit the full definition from quarry_ontology_get_action_type. '
                    + 'Saving does not execute the action.',
        inputSchema:  Tools.Replace,
        outputSchema: Tools.Saved,
    })
    public async replace(
        request: Tools.Replace,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Saved> {

        const { rid, definition } = request;

        await this.actionTypes.replace(principal, rid, definition);

        return { rid };
    }
}
