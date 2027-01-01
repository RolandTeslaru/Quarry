import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import type { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ActionTypeService } from './services/action-type/action-type.service';
import { LinkTypeService } from './services/link-type/link-type.service';
import { ObjectTypeService } from './services/object-type/object-type.service';
import { ResourceCollector } from './services/resource-collector/resource-collector';

@Injectable()
export class OntologySemanticService {

    public constructor(
        public readonly objectTypes: ObjectTypeService,
        public readonly linkTypes:   LinkTypeService,
        public readonly actionTypes: ActionTypeService,
        public readonly collector:   ResourceCollector,
    ) {}



    @Transactional()
    public async getView(principal: Principal, request: Ontology.API.GetView.Request): Promise<Ontology.View> {

        const { objectTypeRids, linkTypeRids } = request;

        const { objectTypes } = await this.objectTypes.getMetas(principal, objectTypeRids);
        const linkTypes       = await this.linkTypes.getMany(principal, linkTypeRids);

        return {
            objectTypes,
            linkTypes,
        };
    }
}
