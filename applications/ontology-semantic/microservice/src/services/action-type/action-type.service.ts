import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { Purges } from '@quarry/platform-kernel/services/Library/services/trash/purges.decorator';
import { ObjectTypeService } from '../object-type/object-type.service';
import { ActionTypeRepository } from './action-type.repository';

import API = Ontology.API.ActionType;
import ActionType = Ontology.ActionType;

const ONTOLOGY = Principal.SELF('ontology.action-type');


// Action types: the ways to change objects, created in the default ontology. When one is saved, every object type
// its effects write must be readable, each one's mappings healthy, and the definition must fit them
// (Ontology.Validation.ActionType). Rows are plain, so row-level security decides who may read or change one.
@Injectable()
export class ActionTypeService {

    constructor(
        private readonly gatekeeper:  GatekeeperService,
        private readonly repository:  ActionTypeRepository,
        private readonly objectTypes: ObjectTypeService,
    ) {}



    // Needs write on the parent folder (RLS).
    public async create(principal: Principal, request: API.Create.Request): Promise<API.Create.Response> {

        await this.assertFitsObjectTypes(principal, request);

        const actionType = await this.repository.create(principal, {
            ...request,
            rid:         ActionType.createRid(),
            ontologyRid: Ontology.DEFAULT_RID,
        });

        return { actionType };
    }



    public async list(principal: Principal): Promise<API.List.Response> {

        const actionTypes = await this.repository.list(principal);

        return { actionTypes };
    }



    public async listForObjectType(
        principal:     Principal,
        objectTypeRid: Ontology.ObjectType.Rid,
    ): Promise<Ontology.API.ObjectType.ListActionTypes.Response> {

        const actionTypes = await this.repository.listForObjectType(principal, objectTypeRid);

        return { actionTypes };
    }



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
    public async replace(principal: Principal, rid: ActionType.Rid, request: API.Replace.Request): Promise<API.Replace.Response> {

        await this.gatekeeper.assert(principal, 'write', rid);
        await this.assertFitsObjectTypes(principal, request);

        await this.repository.replace(principal, rid, request);

        return this.get(principal, rid);
    }



    // One 400 naming every problem; an object type the principal can't read is a 404.
    private async assertFitsObjectTypes(principal: Principal, definition: ActionType.Definition): Promise<void> {

        const objectTypeRids = ActionType.getObjectTypeRids(definition);

        const objectTypes   = await this.objectTypes.getMany(principal, objectTypeRids, { requireAll: true });
        const mappingHealth = await this.objectTypes.getMappingHealth(principal, objectTypes);

        const problems = Ontology.Validation.ActionType.validate(definition, { objectTypes, mappingHealth });

        if (problems.length > 0)
            throw new BadRequestException(problems.join('. '));
    }



    @Purges('action-type')
    private async purge(rid: ActionType.Rid): Promise<void> {
        await this.repository.delete(ONTOLOGY, rid);
    }
}
