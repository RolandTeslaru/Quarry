import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { ObjectTypeService } from '../object-type/object-type.service';
import { ActionTypeRepository } from './action-type.repository';

import API = Ontology.API.ActionType;
import ActionType = Ontology.ActionType;


// Action types: the ways to change an object type's objects, created in the default ontology. When one is saved,
// its object type must be readable, every one of its mappings healthy, and the definition must fit it
// (Ontology.Validation.ActionType). Rows are plain, so row-level security decides who may read or change one.
@Injectable()
export class ActionTypeService {

    constructor(
        private readonly gatekeeper:  GatekeeperService,
        private readonly repository:  ActionTypeRepository,
        private readonly objectTypes: ObjectTypeService,
    ) {}



    // Needs write on the parent folder (RLS, on the library row).
    public async create(principal: Principal, request: API.Create.Request): Promise<API.Create.Response> {

        await this.assertFitsObjectType(principal, request);

        const actionType = await this.repository.create(principal, {
            ...request,
            rid:         ActionType.createRid(),
            ontologyRid: Ontology.DEFAULT_RID,
        });

        return { actionType };
    }



    // Every live action type the principal can read, by name.
    public async list(principal: Principal): Promise<API.List.Response> {

        const actionTypes = await this.repository.list(principal);

        return { actionTypes };
    }



    // An object type's own that the principal can read, by name.
    public async listForObjectType(principal: Principal, objectTypeRid: Ontology.ObjectType.Rid): Promise<Ontology.API.ObjectType.ListActionTypes.Response> {

        const actionTypes = await this.repository.listForObjectType(principal, objectTypeRid);

        return { actionTypes };
    }



    public async get(principal: Principal, rid: ActionType.Rid): Promise<API.Get.Response> {

        const actionType = await this.repository.get(principal, rid);

        if (!actionType)
            throw new NotFoundException('Not found');

        return { actionType };
    }



    // Needs write on it, asserted first: under RLS alone a reader's replace would match no row and read as not found.
    public async replace(principal: Principal, rid: ActionType.Rid, request: API.Replace.Request): Promise<API.Replace.Response> {

        await this.gatekeeper.assert(principal, 'write', rid);
        await this.assertFitsObjectType(principal, request);

        await this.repository.replace(principal, rid, request);

        return this.get(principal, rid);
    }



    // Its object type readable (404 otherwise) and healthy, and the definition fitting it: one 400 naming every problem.
    private async assertFitsObjectType(principal: Principal, definition: ActionType.Definition): Promise<void> {

        const { objectType, mappingHealth } = await this.objectTypes.get(principal, definition.objectTypeRid);

        const problems = Ontology.Validation.ActionType.validate(definition, objectType, mappingHealth);

        if (problems.length > 0)
            throw new BadRequestException(problems.join('. '));
    }
}
