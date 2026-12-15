import { Injectable } from '@nestjs/common';
import { ActionTypeService } from './services/action-type/action-type.service';
import { LinkTypeService } from './services/link-type/link-type.service';
import { ObjectTypeService } from './services/object-type/object-type.service';

@Injectable()
export class OntologySemanticService {

    public constructor(
        public readonly objectTypes: ObjectTypeService,
        public readonly linkTypes:   LinkTypeService,
        public readonly actionTypes: ActionTypeService,
    ) {}
}
