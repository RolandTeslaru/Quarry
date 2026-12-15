import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { MCP, Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { ObjectTypeService } from '../object-type.service';

import Tools = Ontology.MCP.ObjectType;



@Injectable()
export class ObjectTypeTools {

    public constructor(
        private readonly objectTypes: ObjectTypeService,
        private readonly library:     LibraryService,
    ) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_ontology_list_object_types'),
        description:  'Find object types across projects by name. Use nextOffset as offset to continue.',
        inputSchema:  Tools.List.Request,
        outputSchema: Tools.List.Response,
        annotations:  { readOnlyHint: true },
    })
    public async list(
        request: Tools.List.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.List.Response> {

        const { objectTypes, nextOffset } = await this.objectTypes.listMeta(principal, request);

        return {
            objectTypes: objectTypes.map(type => ({
                rid:               type.rid,
                name:              type.name,
                apiName:           type.apiName,
                backingDatasetRid: type.backingDatasetRid,
                propertyCount:     type.propertyCount,
                initialization:    type.initialization,
            })),
            nextOffset,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_ontology_get_object_type'),
        description:  'Inspect property mappings and health. Use definition.backingDatasetRid with quarry_dataset_get '
                    + 'to preview source rows without action edits.',
        inputSchema:  Tools.Get.Request,
        outputSchema: Tools.Get.Response,
        annotations:  { readOnlyHint: true },
    })
    public async get(
        request: Tools.Get.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Get.Response> {

        const { reference } = request;

        const rid = await this.library.resolveReference(principal, reference, Ontology.ObjectType.Rid);
        const { objectType, mappingHealth } = await this.objectTypes.get(principal, rid);

        return {
            rid,
            name:                objectType.name,
            description:         objectType.description,
            initialization:      objectType.initialization,
            initializationError: objectType.initializationError,
            mappingHealth,
            definition: {
                apiName:           objectType.apiName,
                pluralDisplayName: objectType.pluralDisplayName,
                ui:                objectType.ui,
                backingDatasetRid: objectType.backingDatasetRid,
                primaryKey:        objectType.primaryKey,
                titleProperty:     objectType.titleProperty,
                properties:        objectType.properties,
            },
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_ontology_create_object_type'),
        description:  'Map columns to camelCase properties on a PascalCase type. Use property names '
                    + 'for primaryKey and titleProperty. Creation may start indexing. '
                    + 'Check initialization with quarry_ontology_get_object_type.',
        inputSchema:  Tools.Create,
        outputSchema: Tools.Saved,
        annotations:  { destructiveHint: false },
    })
    public async create(
        request: Tools.Create,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Saved> {

        const { objectType } = await this.objectTypes.create(principal, request);

        return { rid: objectType.rid };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_ontology_replace_object_type'),
        description:  'Edit and submit the full definition from quarry_ontology_get_object_type. '
                    + 'Changes may start indexing. Check progress with quarry_ontology_get_indexation.',
        inputSchema:  Tools.Replace,
        outputSchema: Tools.Saved,
    })
    public async replace(
        request: Tools.Replace,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Saved> {

        const { rid, definition } = request;

        await this.objectTypes.replace(principal, rid, definition);

        return { rid };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_ontology_retry_initialization'),
        description:  'Retry failed first-time setup of an object type. '
                    + 'Check initialization with quarry_ontology_get_object_type.',
        inputSchema:  Tools.RetryInitialization,
        outputSchema: Tools.Saved,
        annotations:  { destructiveHint: false },
    })
    public async retryInitialization(
        request: Tools.RetryInitialization,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Saved> {

        const { rid } = request;

        await this.objectTypes.retryInitialization(principal, rid);

        return { rid };
    }
}
