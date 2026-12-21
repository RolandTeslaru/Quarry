import { Module } from '@nestjs/common';
import { OntologySemanticModule } from '@quarry/ontology-semantic-microservice';
import { OntologyStorageModule } from '@quarry/ontology-storage-microservice';
import { OntologyQueryController } from './controllers/http.controller';
import { OntologyQueryService } from './ontology-query.service';
import { WayfinderModule } from './services/wayfinder/wayfinder.module';

@Module({
    imports:     [OntologySemanticModule, OntologyStorageModule, WayfinderModule],
    controllers: [OntologyQueryController],
    providers:   [OntologyQueryService],
    exports:     [OntologyQueryService],
})
export class OntologyQueryModule {}
