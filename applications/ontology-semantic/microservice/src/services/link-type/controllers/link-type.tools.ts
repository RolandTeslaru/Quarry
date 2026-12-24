import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { MCP, Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { LinkTypeService } from '../link-type.service';

import Tools = Ontology.MCP.LinkType;



@Injectable()
export class LinkTypeTools {

    public constructor(
        private readonly linkTypes: LinkTypeService,
        private readonly library:   LibraryService,
    ) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_ontology_list_link_types'),
        description:  'List links for one or all types. Follow either side with quarry_ontology_get_object_type.',
        inputSchema:  Tools.List.Request,
        outputSchema: Tools.List.Response,
        annotations:  { readOnlyHint: true },
    })
    public async list(
        request: Tools.List.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.List.Response> {

        const { objectTypeRid } = request;

        const { linkTypes } = objectTypeRid
            ? await this.linkTypes.listForObjectType(principal, objectTypeRid)
            : await this.linkTypes.list(principal);

        const { items, nextOffset } = MCP.Page.select(linkTypes, request);

        return {
            linkTypes: items.map(type => ({
                rid:   type.rid,
                name:  type.name,
                sides: type.sides,
            })),
            nextOffset,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_ontology_get_link_type'),
        description:  'Inspect both directions of a link type, its backing keys and their mapping health.',
        inputSchema:  Tools.Get.Request,
        outputSchema: Tools.Get.Response,
        annotations:  { readOnlyHint: true },
    })
    public async get(
        request: Tools.Get.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Get.Response> {

        const { reference } = request;

        const rid = await this.library.resolveReference(principal, reference, Ontology.LinkType.Rid);
        const { linkType, mappingHealth } = await this.linkTypes.get(principal, rid);

        return {
            rid,
            name:        linkType.name,
            description: linkType.description,
            mappingHealth,
            definition: {
                sides:   linkType.sides,
                backing: linkType.backing,
            },
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_ontology_create_link_type'),
        description:  'Define a link backed by a foreign key, join dataset or intermediary object type. '
                    + 'If Order (from) stores customerId for Customer (to), use foreignKey.side="from". '
                    + 'Set oneToOne only if no two Orders share a Customer.',
        inputSchema:  Tools.Create,
        outputSchema: Tools.Saved,
        annotations:  { destructiveHint: false },
    })
    public async create(
        request: Tools.Create,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Saved> {

        const { linkType } = await this.linkTypes.create(principal, request);

        return { rid: linkType.rid };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_ontology_replace_link_type'),
        description:  'Edit and submit the full definition from quarry_ontology_get_link_type, including both sides.',
        inputSchema:  Tools.Replace,
        outputSchema: Tools.Saved,
    })
    public async replace(
        request: Tools.Replace,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Saved> {

        const { rid, definition } = request;

        await this.linkTypes.replace(principal, rid, definition);

        return { rid };
    }
}
