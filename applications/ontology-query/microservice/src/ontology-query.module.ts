import { Module } from '@nestjs/common';
import { ClsModule } from 'nestjs-cls';
import { OntologySemanticModule } from '@quarry/ontology-semantic-microservice';
import { OntologyStorageModule } from '@quarry/ontology-storage-microservice';
import { OntologyQueryController } from './controllers/http.controller';
import { ObjectDatabase } from './object.database';
import { ObjectRepository } from './object.repository';
import { OntologyQueryService } from './ontology-query.service';
import { WayfinderController } from './services/wayfinder/controllers/http.controller';
import { WayfinderRepository } from './services/wayfinder/wayfinder.repository';
import { WayfinderService } from './services/wayfinder/wayfinder.service';

@Module({
    imports: [
        ClsModule.registerPlugins([ObjectDatabase.transactions]),
        OntologySemanticModule,
        OntologyStorageModule,
    ],
    controllers: [OntologyQueryController, WayfinderController],
    providers: [
        ObjectDatabase,
        ObjectRepository,
        OntologyQueryService,
        WayfinderRepository,
        WayfinderService,
    ],
    exports: [OntologyQueryService],
})
export class OntologyQueryModule {}
