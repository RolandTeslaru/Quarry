import { Injectable } from '@nestjs/common';
import { type Dataset, type Forge, Foundations, Holocron, Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { type JobConnection, type LiveGeneration, type TableFamily, TabularIndexRepository } from './tabular/tabular-index.repository';

import Edit = Ontology.Edit;
import ObjectType = Ontology.ObjectType;
import Property = Ontology.Property;

// It works on its index server as the service: whoever asked was checked first, by HolocronService.
const OBJECT_DATABASE = Principal.SELF('holocron.object-database');

// Builds run on main until object types have other branches.
const BRANCH = Foundations.MAIN_BRANCH;

// A live generation, as its readers see it: which, and the job that built it.
export type LiveIndexGeneration = Pick<LiveGeneration, 'generation' | 'jobRid'>;


// Holocron's object database: each object type's index, one kind each (tabular now, graph later), and the generations an
// generation job loads into it from its merged dataset:
//
//   openGeneration      the next generation's empty table, and a login that may only INSERT into it.
//   commitGeneration    the generation goes live, built by the job from its source dataset, with the edits made
//                         while it was built.
//   abortGeneration     the open generation dropped, and its login.
//   getLiveGenerations  each object type's live generation, and the job that built it.
//   applyEdits            an action's edits on each object type's live generation, at once, in one transaction.
//
// Nothing is leased yet: a runtime that dies leaves its generation open, and the type's next open fails until it's aborted.
@Injectable()
export class ObjectDatabaseService {

    constructor(
        private readonly tabular: TabularIndexRepository,
    ) {}



    public async openGeneration(objectType: ObjectType): Promise<JobConnection> {

        const index   = this.getIndex(objectType.rid);
        const columns = this.getColumns(objectType);

        await this.tabular.openGeneration(OBJECT_DATABASE, index, objectType.primaryKey, columns);

        return this.tabular.createLoaderRole(OBJECT_DATABASE, index);
    }



    // The catch-up edits are those its merged dataset lacks: made after its run drained the queue. Read through
    // getCatchUpEdits under the generation's lock, so none slips in between the read and the swap.
    public async commitGeneration(
        objectType:      ObjectType,
        jobRid:          Forge.Job.Rid,
        source:          Holocron.API.Generation.Commit.Request['source'],
        getCatchUpEdits: () => Promise<Edit[]>,
    ): Promise<void> {

        const index = this.getIndex(objectType.rid);

        // No Postgres lookup indexes yet: the link keys' come with link types' indexing.
        await this.tabular.commitGeneration(
            OBJECT_DATABASE,
            index,
            jobRid,
            source,
            [],
            objectType.primaryKey,
            getCatchUpEdits,
        );
    }



    public async abortGeneration(objectTypeRid: ObjectType.Rid): Promise<void> {

        const index = this.getIndex(objectTypeRid);

        await this.tabular.abortGeneration(OBJECT_DATABASE, index);
    }



    // Every object type's edits on its live generation, in one transaction: a read sees the whole action or none of it.
    // The edit queue keeps them all the same: the next indexation takes them into the merged dataset.
    public async applyEdits(objectTypes: Record<ObjectType.Rid, ObjectType>, edits: Edit[]): Promise<void> {

        const families = Object.values(objectTypes).map(objectType => ({
            family:           this.getIndex(objectType.rid),
            primaryKeyColumn: objectType.primaryKey,
            edits:            edits.filter(edit => edit.objectTypeRid === objectType.rid),
        }));

        await this.tabular.applyEdits(OBJECT_DATABASE, families);
    }



    // Null for an object type never indexed on the branch.
    public async getLiveGenerations(
        objectTypeRids: ObjectType.Rid[],
        branch:         Foundations.Branch,
    ): Promise<Record<ObjectType.Rid, LiveIndexGeneration | null>> {

        const live: Record<ObjectType.Rid, LiveIndexGeneration | null> = {};

        for (const objectTypeRid of objectTypeRids) {
            const index   = this.getIndex(objectTypeRid, branch);
            const generation = await this.tabular.getLiveGeneration(OBJECT_DATABASE, index);

            if (!generation)
                live[objectTypeRid] = null;
            else
                live[objectTypeRid] = {
                    generation: generation.generation,
                    jobRid:     generation.jobRid,
                };
        }

        return live;
    }



    private getIndex(objectTypeRid: ObjectType.Rid, branch: Foundations.Branch = BRANCH): TableFamily {
        return { resourceRid: objectTypeRid, branch, prefix: 'ot' };
    }



    private getColumns(objectType: ObjectType): Record<Property.ApiName, Property.Type> {
        return Object.fromEntries(
            Foundations.getEntries(objectType.properties).map(([apiName, property]) => [apiName, property.type]),
        );
    }
}
