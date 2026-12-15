import { Module } from '@nestjs/common';
import { ActionTypeModule } from './services/action-type/action-type.module';
import { OntologySemanticService } from './ontology-semantic.service';
import { LinkTypeModule } from './services/link-type/link-type.module';
import { ObjectTypeModule } from './services/object-type/object-type.module';

@Module({
    imports:   [
        ObjectTypeModule,
        LinkTypeModule,
        ActionTypeModule,
    ],
    providers: [OntologySemanticService],
    exports:   [OntologySemanticService],
})
export class OntologySemanticModule {}
