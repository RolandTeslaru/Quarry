import { Module } from '@nestjs/common';
import { SchemaMapRepository } from './schema-map.repository';
import { SchemaMapService } from './schema-map.service';
import { SchemaMapController } from './controllers/http.controller';

/** The Architecture app's schema map: the database's tables and references, read from Postgres's catalog. */
@Module({
    controllers: [SchemaMapController],
    providers:   [SchemaMapService, SchemaMapRepository],
})
export class SchemaMapModule {}
