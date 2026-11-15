import { Module } from '@nestjs/common';
import { ObjectTypeModule } from '../object-type/object-type.module';
import { HolocronService } from './holocron.service';
import { TabularIndexDatabase } from './tabular/tabular-index.database';
import { TabularIndexRepository } from './tabular/tabular-index.repository';

/** Holocron: the ontology's object storage — where its objects are indexed, and later read from. Indexes object types' definitions. */
@Module({
    imports:   [ObjectTypeModule],
    providers: [TabularIndexDatabase, TabularIndexRepository, HolocronService],
    exports:   [HolocronService],
})
export class HolocronModule {}
