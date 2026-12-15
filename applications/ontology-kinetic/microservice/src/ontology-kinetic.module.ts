import { Module } from '@nestjs/common';
import { OntologySemanticModule } from '@quarry/ontology-semantic-microservice';
import { OntologyStorageModule } from '@quarry/ontology-storage-microservice';
import { KineticController } from './controllers/http.controller';
import { KineticTools } from './controllers/kinetic.tools';
import { OntologyKineticService } from './ontology-kinetic.service';

@Module({
    imports:     [OntologySemanticModule, OntologyStorageModule],
    controllers: [KineticController],
    providers:   [OntologyKineticService, KineticTools],
    exports:     [OntologyKineticService],
})
export class OntologyKineticModule {}
