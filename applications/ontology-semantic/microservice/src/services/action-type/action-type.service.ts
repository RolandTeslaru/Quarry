import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { Purges } from '@quarry/platform-kernel/services/Library/services/trash/purges.decorator';
import { LinkTypeService } from '../link-type/link-type.service';
import { ObjectTypeService } from '../object-type/object-type.service';
import { ActionTypeRepository } from './action-type.repository';

import API        = Ontology.API.ActionType;
import ActionType = Ontology.ActionType;
import ObjectType = Ontology.ObjectType;

const ONTOLOGY = Principal.SELF('ontology.action-type');

@Injectable()
export class ActionTypeService {

    public constructor(
        private readonly gatekeeper:  GatekeeperService,
        private readonly repository:  ActionTypeRepository,
        private readonly objectTypes: ObjectTypeService,
        private readonly linkTypes:   LinkTypeService,
    ) {}



    @Transactional()
    public async create(principal: Principal, request: API.Create.Request): Promise<API.Create.Response> {

        const parameters = await this.getParameters(principal, request);

        const actionType = await this.repository.create(principal, {
            ...request,
            parameters,
            rid:         ActionType.createRid(),
            ontologyRid: Ontology.DEFAULT_RID,
        });

        return { actionType };
    }



    @Transactional()
    public async list(principal: Principal, request: Partial<API.List.Request> = {}): Promise<API.List.Response> {

        const parsed = API.List.Request.parse(request);
        const page   = await this.repository.list(principal, parsed);

        if (!parsed.includeObjectTypeMetas)
            return page;

        const objectTypeRids = new Set<ObjectType.Rid>();

        for (const actionType of page.actionTypes)
            for (const rid of ActionType.getObjectTypeRids(actionType))
                objectTypeRids.add(rid);

        const { objectTypes } = await this.objectTypes.getMetas(principal, objectTypeRids);

        return {
            ...page,
            objectTypes,
        };
    }



    @Transactional()
    public async get(principal: Principal, rid: ActionType.Rid): Promise<API.Get.Response> {

        const actionType = await this.repository.get(principal, rid);

        if (!actionType)
            throw new NotFoundException('Not found');

        return {
            actionType,
            objectTypeRids: ActionType.getObjectTypeRids(actionType),
        };
    }



    // Asserted first: under RLS alone a reader's replace would match no row and read as not found.
    @Transactional()
    public async replace(
        principal: Principal,
        rid:       ActionType.Rid,
        request:   API.Replace.Request,
    ): Promise<API.Replace.Response> {

        await this.gatekeeper.assert(principal, 'write', rid);

        const parameters = await this.getParameters(principal, request);

        await this.repository.replace(principal, rid, {
            ...request,
            parameters,
        });

        return this.get(principal, rid);
    }



    private async getParameters(
        principal:  Principal,
        definition: ActionType.Definition,
    ): Promise<ActionType['parameters']> {

        const objectTypeRids = ActionType.getObjectTypeRids(definition);

        const objectTypes   = await this.objectTypes.getMany(principal, objectTypeRids, { requireAll: true });
        const mappingHealth = await this.objectTypes.getMappingHealth(principal, objectTypes);

        const problems = Ontology.Validation.ActionType.validate(definition, { objectTypes, mappingHealth });

        if (problems.length > 0)
            throw new BadRequestException(problems.join('. '));

        const keys = await this.linkTypes.getForeignKeys(principal, objectTypes);

        return ActionType.getParametersWithForeignKeys(definition, keys);
    }



    @Purges('action-type')
    @Transactional()
    private async purge(rid: ActionType.Rid): Promise<void> {
        await this.repository.delete(ONTOLOGY, rid);
    }
}
