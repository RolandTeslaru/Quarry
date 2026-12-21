import { Module } from '@nestjs/common';
import { OntologySemanticModule } from '@quarry/ontology-semantic-microservice';
import { OntologyStorageModule } from '@quarry/ontology-storage-microservice';
import { WayfinderController } from './controllers/http.controller';
import { WayfinderService } from './wayfinder.service';

@Module({
    imports:     [OntologySemanticModule, OntologyStorageModule],
    controllers: [WayfinderController],
    providers:   [WayfinderService],
    exports:     [WayfinderService],
})
export class WayfinderModule {}
