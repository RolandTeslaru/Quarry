import { Module } from '@nestjs/common';
import { OntologyQueryService } from './ontology-query.service';

@Module({
    providers: [OntologyQueryService],
    exports:   [OntologyQueryService],
})
export class OntologyQueryModule {}
