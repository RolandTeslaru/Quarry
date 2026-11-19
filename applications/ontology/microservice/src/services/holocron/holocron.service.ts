import { ForbiddenException, Inject, Injectable, forwardRef } from '@nestjs/common';
import { type Dataset, type Forge, Foundations, Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { CatalogService } from '@quarry/catalog-microservice';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { ObjectTypeService } from '../object-type/object-type.service';
import { EditQueueRepository } from './edit-queue/edit-queue.repository';
import { PipelineService } from './pipeline/pipeline.service';
import { type IndexedResource, type JobConnection, TabularIndexRepository } from './tabular/tabular-index.repository';

import Holocron = Ontology.Holocron;
import ObjectType = Ontology.ObjectType;
import Property = Ontology.Property;

// Holocron works on its index server as the service: whoever asked was checked first, by its own routes.
export const HOLOCRON = Principal.SELF('holocron');

// Builds run on main until object types have other branches.
const BRANCH = Foundations.MAIN_BRANCH;


// Holocron: the ontology's object storage, one index kind each: tabular now, graph later. An index job's runtime
// builds its object type's next version, with the job's token (write on the object type, from its scope):
//
//   openIndexVersion    the next version's empty table, and a login that may only INSERT into it.
//   commitIndexVersion  the version goes live, built by the token's job from the inputs it loaded.
//   abortIndexVersion   the open version dropped, and its login.
//
// Nothing is leased yet: a runtime that dies leaves its version open, and the type's next open fails until it's aborted.
//
// An object type, once it's created or saved:
//
//   initializeObjectType      Holocron's account granted what its pipeline reads and writes, then its pipeline made.
//   replaceObjectType         the same grants, for a backing dataset it may have switched to, then its pipeline's
//                             replacement, if the save changed what the pipeline reads.
//
// And the edit queue, for the actions Kinetics runs:
//
//   appendEdits               one action's edits, all or none, each object type's in its own order. Not applied yet.
//   runObjectTypeIndexation   an object type's queued edits into its edits dataset, then its pipeline. Also run when
//                             its latest merge recipe is published (listeners/recipe-changed.processor.ts).
@Injectable()
export class HolocronService {

    constructor(
        private readonly gatekeeper:  GatekeeperService,
        private readonly tabular:     TabularIndexRepository,
        private readonly editQueue:   EditQueueRepository,
        @Inject(forwardRef(() => ObjectTypeService))        // it injects Holocron back, for its pipelines
        private readonly objectTypes: ObjectTypeService,
        private readonly catalog:     CatalogService,
        private readonly pipeline:    PipelineService,
    ) {}



    // A new object type, set up: Holocron's account granted what its pipeline's builds need, then its pipeline.
    public async initializeObjectType(objectType: ObjectType): Promise<void> {

        await this.ensureGrants(objectType);
        await this.pipeline.initialize(objectType);
    }



    // An object type before and after a save: Holocron's account granted on what it reads now, then its pipeline's
    // replacement.
    public async replaceObjectType(before: ObjectType, after: ObjectType): Promise<void> {

        await this.ensureGrants(after);
        await this.pipeline.createReplacement(before, after);
    }



    // Whoever ran the action was checked by Kinetics: the queue is the service's to write.
    public async appendEdits(edits: Ontology.Edit.Draft[]): Promise<Ontology.Edit[]> {

        return this.editQueue.append(HOLOCRON, edits);
    }



    // Runs an object type's indexation. Every 6 hours (a schedule, not built yet), and when its schema changes:
    //
    //   1. Every edit still in its queue. The newest, N, bounds the drain: appends to one object type commit in
    //      sequence order, so every edit up to N is in, and one landing meanwhile gets N+1 or later.
    //   2. Those appended to its edits dataset (Holocron.FS, created the first time) as one version, committed before
    //      anything leaves the queue. Parquet, with each edit's properties as a JSON string, so a property left out
    //      stays apart from one set to null.
    //   3. Drained: they're in the dataset now. A crash before this appends them again next run; the merge drops
    //      duplicate edit RIDs.
    //   4. Its pipeline's latest version run: merge, then load into the tabular database (PipelineService.run).
    //      Returns once Forge has the build; its jobs run on the agent.
    public async runObjectTypeIndexation(objectTypeRid: ObjectType.Rid): Promise<void> {

        const { objectType } = await this.objectTypes.get(HOLOCRON, objectTypeRid, { includeMappingHealth: false });
        const edits          = await this.editQueue.list(HOLOCRON, objectTypeRid);

        if (edits.length > 0) {
            const upTo = edits[edits.length - 1].sequence;

            const path    = Holocron.FS.EditDataset.getPath(objectType.ontologyRid, objectTypeRid);
            const dataset = await this.catalog.getOrCreateByReference(HOLOCRON, path);

            const rows = edits.map(edit => ({
                ...edit,
                properties: JSON.stringify(edit.properties),
            }));

            await this.catalog.transaction
                .begin(HOLOCRON, dataset.rid, 'append', { type: 'user-api' })
                .writeFromJsonToParquet(`edits-${upTo}.parquet`, rows)
                .commit();

            await this.editQueue.drain(HOLOCRON, objectTypeRid, upTo);
        }

        await this.pipeline.run(objectType);
    }



    @SecurityGate('write')
    public async openIndexVersion(principal: Principal.User, objectTypeRid: ObjectType.Rid): Promise<JobConnection> {

        this.requireJob(principal);

        const { objectType } = await this.objectTypes.get(principal, objectTypeRid);
        const index          = this.getIndex(objectTypeRid);
        const columns        = this.getColumns(objectType);

        await this.tabular.openVersion(HOLOCRON, index, objectType.primaryKey, columns);

        return this.tabular.createLoaderRole(HOLOCRON, index);
    }



    @SecurityGate('write')
    public async commitIndexVersion(
        principal:     Principal.User,
        objectTypeRid: ObjectType.Rid,
        inputs:        Record<Dataset.Rid, Dataset.Sequence>,
    ): Promise<void> {

        const jobRid = this.requireJob(principal);
        const index  = this.getIndex(objectTypeRid);

        // No secondary indexes yet: the link keys' come with link types' indexing.
        await this.tabular.commitVersion(HOLOCRON, index, jobRid, inputs, []);
    }



    // Cleanup works on a type trashed meanwhile.
    @SecurityGate('write', { allowTrashed: true })
    public async abortIndexVersion(principal: Principal.User, objectTypeRid: ObjectType.Rid): Promise<void> {

        this.requireJob(principal);

        const index = this.getIndex(objectTypeRid);

        await this.tabular.abortVersion(HOLOCRON, index);
    }



    // Each object type's live version and the job that built it; null if it was never indexed on the branch.
    public async getLiveIndexVersions(
        objectTypeRids: ObjectType.Rid[],
        branch:         Foundations.Branch,
    ): Promise<Record<ObjectType.Rid, { version: number; jobRid: Forge.Job.Rid } | null>> {

        const live: Record<ObjectType.Rid, { version: number; jobRid: Forge.Job.Rid } | null> = {};

        for (const objectTypeRid of objectTypeRids) {
            const index   = { resourceRid: objectTypeRid, branch, prefix: 'ot' as const };
            const version = await this.tabular.getLiveVersion(HOLOCRON, index);

            if (!version)
                live[objectTypeRid] = null;
            else
                live[objectTypeRid] = {
                    version: version.version,
                    jobRid:  version.jobRid,
                };
        }

        return live;
    }



    // A running job's token, never a person's session: its job, from the token's provenance.
    private requireJob(principal: Principal.User): Forge.Job.Rid {

        const { via, provenance } = principal;

        if (via !== 'forge-job' || provenance?.type !== 'forge-job')
            throw new ForbiddenException('Only a running job builds an index');

        return provenance.jobRid;
    }



    private getIndex(objectTypeRid: ObjectType.Rid): IndexedResource {
        return { resourceRid: objectTypeRid, branch: BRANCH, prefix: 'ot' };
    }



    // A column per property, of its type.
    private getColumns(objectType: ObjectType): Record<Property.ApiName, Property.Type> {
        return Object.fromEntries(
            Foundations.getEntries(objectType.properties).map(([apiName, property]) => [apiName, property.type]),
        );
    }



    // Holocron's account granted what an object type's pipeline needs, in one batch: read on the backing dataset, which
    // its merge reads, and write on the object type, which its load writes. The service grants them: the object
    // type's creator may not manage its backing dataset. Granting again changes nothing.
    private async ensureGrants(objectType: ObjectType): Promise<void> {

        const subject = Holocron.ACCOUNT.GrantSubject;

        await this.gatekeeper.grantMany(HOLOCRON, [
            { resourceRid: objectType.backingDatasetRid, subject, role: 'viewer' },
            { resourceRid: objectType.rid,               subject, role: 'editor' },
        ]);
    }
}
