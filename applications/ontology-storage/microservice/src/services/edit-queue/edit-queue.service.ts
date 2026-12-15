import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { EditQueueRepository } from './edit-queue.repository';

import Edit       = Ontology.Edit;
import ObjectType = Ontology.ObjectType;

@Injectable()
export class EditQueueService {

    public constructor(private readonly repository: EditQueueRepository) {}



    @Transactional()
    public async append(principal: Principal, drafts: Edit.Draft[]): Promise<Edit[]> {
        return this.repository.append(principal, drafts);
    }



    @Transactional()
    public async list(principal: Principal, objectTypeRid: ObjectType.Rid, after?: Edit.Sequence): Promise<Edit[]> {
        return this.repository.list(principal, objectTypeRid, after);
    }



    @Transactional()
    public async listQueuedObjectTypes(principal: Principal.Service): Promise<ObjectType.Rid[]> {
        return this.repository.listQueuedObjectTypes(principal);
    }



    @Transactional()
    public async drain(principal: Principal, objectTypeRid: ObjectType.Rid, upTo: Edit.Sequence): Promise<void> {
        await this.repository.drain(principal, objectTypeRid, upTo);
    }
}
