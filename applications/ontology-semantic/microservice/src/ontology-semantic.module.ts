import { Module } from '@nestjs/common';
import { OntologySemanticController } from './controllers/http.controller';
import { OntologySemanticService } from './ontology-semantic.service';
import { ActionTypeModule } from './services/action-type/action-type.module';
import { LinkTypeModule } from './services/link-type/link-type.module';
import { ObjectTypeModule } from './services/object-type/object-type.module';

@Module({
    imports: [
        ObjectTypeModule,
        LinkTypeModule,
        ActionTypeModule,
    ],
    controllers: [OntologySemanticController],
    providers:   [OntologySemanticService],
    exports:     [OntologySemanticService],
})
export class OntologySemanticModule {}
