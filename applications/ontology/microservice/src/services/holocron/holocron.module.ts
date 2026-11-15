import { Module } from '@nestjs/common';
import { ObjectTypeModule } from '../object-type/object-type.module';
import { HolocronService } from './holocron.service';
import { HolocronRuntimeController } from './controllers/runtime-http.controller';
import { TabularIndexDatabase } from './tabular/tabular-index.database';
import { TabularIndexRepository } from './tabular/tabular-index.repository';

/** Holocron: the ontology's object storage — where its objects are indexed, and later read from. Indexes object types' definitions. */
@Module({
    imports:     [ObjectTypeModule],
    controllers: [
        // a running index job's runtime: its login to the index
        HolocronRuntimeController,
    ],
    providers:   [TabularIndexDatabase, TabularIndexRepository, HolocronService],
})
export class HolocronModule {}
