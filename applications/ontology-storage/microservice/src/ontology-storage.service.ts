import { Injectable } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import { Foundations, Ontology } from '@quarry/shared/domain';
import { EditQueueService } from './services/edit-queue/edit-queue.service';
import { GenerationService } from './services/generation/generation.service';
import { TabularDB } from './services/tabular/tabular.db';

import ObjectType = Ontology.ObjectType;

@Injectable()
export class OntologyStorageService {

    public constructor(
        public readonly editQueue:   EditQueueService,
        public readonly generations: GenerationService,
    ) {}



    // The table each type is read from now. Look them all up before reading: a table that went live after the read
    // began would look empty to it.
    public async getLiveTables(objectTypes: ObjectType[]): Promise<OntologyStorageService.Tables> {

        const live = await this.generations.getLive(objectTypes.map(objectType => objectType.rid), Foundations.MAIN_BRANCH);

        const tables: OntologyStorageService.Tables = {};

        for (const objectType of objectTypes) {
            const generation = live[objectType.rid]?.generation;

            if (generation === undefined)
                continue;

            const name = TabularDB.getTableName(objectType.rid, generation);

            tables[objectType.rid] = {
                objectType,
                generation,
                table:      sql.id(TabularDB.OBJECTS_SCHEMA, name),
                titleOrder: TabularDB.getTitleOrder(objectType),
            };
        }

        return tables;
    }
}



export namespace OntologyStorageService {

    export const TITLE_SORT_LENGTH = TabularDB.TITLE_SORT_LENGTH;

    export interface Table extends Ontology.Generation.Live {
        table:      RawBuilder<unknown>;
        titleOrder: RawBuilder<unknown>;    // what its title index sorts by
    }

    export type Tables = Record<ObjectType.Rid, Table>;
}
