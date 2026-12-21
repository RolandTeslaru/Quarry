import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql, type QueryExecutorProvider, type RawBuilder } from 'kysely';
import type { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { EditQueueService } from './services/edit-queue/edit-queue.service';
import { GenerationService } from './services/generation/generation.service';
import { getProjection, GraphRepository } from './services/tabular/graph.repository';
import { ReadRepository } from './services/tabular/read.repository';
import { TabularDatabase } from './services/tabular/tabular.database';
import { TabularDB } from './services/tabular/tabular.db';

@Injectable()
export class OntologyStorageService {

    public constructor(
        private readonly repository: ReadRepository,
        private readonly graphs:     GraphRepository,
        public readonly editQueue:   EditQueueService,
        public readonly generations: GenerationService,
    ) {}



    public async prepareGraph(
        principal: Principal,
        live:      Ontology.Generation.Live[],
        mappings:  OntologyStorageService.Mapping[],
    ) {

        const projection = getProjection(live, mappings);
        const ready      = await this.graphs.register(principal, projection);

        if (!ready)
            await this.graphs.build(principal, projection.name);

        return {
            name:   projection.name,
            labels: projection.labels,
        };
    }



    @Transactional(TabularDatabase.connectionName)
    public async withReadTransaction<T>(
        principal: Principal,
        live:      Iterable<Ontology.Generation.Live>,
        work:      OntologyStorageService.Read<T>,
    ): Promise<T> {

        const tables: OntologyStorageService.Tables = {};

        for (const { objectType, generation } of live) {
            const name = TabularDB.getTableName(objectType.rid, generation);

            tables[objectType.rid] = {
                objectType,
                generation,
                table: sql.id(TabularDB.OBJECTS_SCHEMA, name),
            };
        }

        return this.repository.withReadTransaction(principal, trx => work(trx, tables));
    }
}



export namespace OntologyStorageService {

    export interface Mapping {
        source:   Ontology.ObjectType.Rid;
        property: Ontology.Property.ApiName;
        target:   Ontology.ObjectType.Rid;
        pk:       Ontology.Property.ApiName;
        label:    string;
    }

    export interface Table extends Ontology.Generation.Live {
        table: RawBuilder<unknown>;
    }

    export type Tables = Record<Ontology.ObjectType.Rid, Table>;

    export type Read<T> = (trx: QueryExecutorProvider, tables: Tables) => Promise<T>;
}
