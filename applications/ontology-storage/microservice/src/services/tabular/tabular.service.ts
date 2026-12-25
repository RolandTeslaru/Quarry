import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Ontology } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { TabularDatabase } from './tabular.database';
import { TabularDB } from './tabular.db';
import {
    type FamilyEdits,
    type GenerationTable,
    type JobConnection,
    type TableFamily,
    TabularWriteRepository,
} from './tabular-write.repository';

import Property = Ontology.Property;

const log = System.log.withContext('OntologyStorage.Tabular');

@Injectable()
export class TabularService {

    public constructor(
        private readonly repository: TabularWriteRepository,
    ) {}



    public async createTable(
        principal:  Principal.Service,
        family:     TableFamily,
        generation: number,
        primaryKey: Property.ApiName,
        columns:    Record<Property.ApiName, Property.Type>,
    ): Promise<JobConnection> {

        await this.repository.createTable(principal, family, generation, primaryKey, columns);

        return this.repository.createLoaderRole(principal, family, generation);
    }



    @Transactional(TabularDatabase.connectionName)
    public async prepareTable(
        principal:     Principal.Service,
        family:        TableFamily,
        generation:    number,
        objectType:    Pick<Ontology.ObjectType, 'primaryKey' | 'titleProperty' | 'properties'>,
        catchUpEdits:  Ontology.Edit[],
        lookupColumns: Property.ApiName[],
    ): Promise<void> {
        await this.repository.prepareTable(
            principal,
            family,
            generation,
            objectType,
            catchUpEdits,
            lookupColumns,
        );
    }



    public async dropTable(principal: Principal.Service, family: TableFamily, generation: number): Promise<void> {

        // NOLOGIN must commit before we disconnect the loader or it can reconnect.
        await this.repository.refuseLoader(principal, family, generation);
        await this.repository.dropTableAndLoginRole(principal, family, generation);
    }



    // Each drop commits independently so a locked table cannot roll back the others.
    public async dropOlderTables(
        principal: Principal.Service,
        live:      Iterable<GenerationTable>,
        kept:      GenerationTable[],
    ): Promise<Ontology.Sweep.RetiredGenerations.Result> {

        const older     = await this.repository.listOlder(principal, live);
        const keptNames = new Set(kept.map(getTableName));

        let dropped = 0;
        let failed  = 0;

        for (const table of older) {
            if (keptNames.has(getTableName(table)))
                continue;

            try {
                await this.repository.dropTableAndLoginRole(principal, table, table.generation);

                dropped += 1;
            }
            catch (error) {
                failed += 1;

                log.warning('Could not drop retired generation', {
                    ...table,
                    error: error instanceof Error ? error.message : String(error),
                });
            }
        }

        return {
            dropped,
            failed,
        };
    }



    @Transactional(TabularDatabase.connectionName)
    public async applyEdits(principal: Principal.Service, families: FamilyEdits[]): Promise<void> {
        await this.repository.applyEdits(principal, families);
    }



    // PostgreSQL requires concurrent index changes to run outside a transaction.
    public async syncLookupIndexes(
        principal:  Principal.Service,
        family:     TableFamily,
        generation: number,
        columns:    Property.ApiName[],
    ): Promise<void> {
        await this.repository.syncLookupIndexes(principal, family, generation, columns);
    }
}



const getTableName = ({ resourceRid, generation }: GenerationTable) => TabularDB.getTableName(resourceRid, generation);
