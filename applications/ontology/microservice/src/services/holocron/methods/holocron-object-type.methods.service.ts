import { ForbiddenException, Inject, Injectable, forwardRef } from '@nestjs/common';
import { type Dataset, type Forge, Foundations, Holocron, Ontology } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { CatalogService } from '@quarry/catalog-microservice';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { CacheService, Cached } from '@quarry/platform-kernel/infra/cache';
import { ObjectTypeService } from '../../object-type/object-type.service';
import { LinkTypeService } from '../../link-type/link-type.service';
import { EditQueueRepository } from '../edit-queue/edit-queue.repository';
import { type LiveIndexGeneration, ObjectDatabaseService } from '../object-database/object-database.service';
import { PipelineService } from '../pipeline/pipeline.service';

import ObjectType = Ontology.ObjectType;

// Holocron works as the service: whoever asked was checked first, by its own routes or by Kinetics. Its own, not
// holocron.service.ts's HOLOCRON: that file imports this one.
const HOLOCRON = Principal.SELF('holocron');

const log = System.log.withContext('Holocron');


// An object type's life in Holocron: its pipeline, its indexation, and its generations, which a generation job's
// runtime opens and commits with the job's token (write on the object type, from its scope).
// HolocronService.objectType: a class of its own, so @SecurityGate gates its methods.
@Injectable()
export class ObjectTypeMethods {

    constructor(
        private readonly gatekeeper:     GatekeeperService,             // @SecurityGate's
        private readonly editQueue:      EditQueueRepository,
        @Inject(forwardRef(() => ObjectTypeService))                    // it injects Holocron back, for its pipelines
        private readonly objectTypes:    ObjectTypeService,
        @Inject(forwardRef(() => LinkTypeService))                      // through ObjectTypeService, the same way
        private readonly linkTypes:      LinkTypeService,
        private readonly catalog:        CatalogService,
        private readonly pipeline:       PipelineService,
        private readonly objectDatabase: ObjectDatabaseService,
        private readonly cache:          CacheService,              // @Cached's, and the invalidations
    ) {}



    // A new object type, set up: Holocron's account granted what its pipeline's builds need, then its pipeline.
    public async initialize(objectType: ObjectType): Promise<void> {

        // A new type backed by this dataset.
        this.cache.invalidate(Holocron.Cache.BackedObjectTypes.getKey(objectType.backingDatasetRid));

        await this.ensureGrants(objectType);
        await this.pipeline.initialize(objectType);
    }



    // An object type before and after a save: Holocron's account granted on what it reads now, then its pipeline's
    // replacement.
    public async replace(before: ObjectType, after: ObjectType): Promise<void> {

        // Its backing dataset may have switched: both lists change.
        this.cache.invalidate(Holocron.Cache.BackedObjectTypes.getKey(before.backingDatasetRid));
        this.cache.invalidate(Holocron.Cache.BackedObjectTypes.getKey(after.backingDatasetRid));

        await this.ensureGrants(after);
        await this.pipeline.createReplacement(before, after);
    }



    // Its pipeline as it is now, for whoever can read the object type: null before it has one.
    @SecurityGate('read')
    public async getPipeline(principal: Principal, objectTypeRid: ObjectType.Rid): Promise<Holocron.Pipeline | null> {
        return this.pipeline.get(objectTypeRid);
    }



    // Its queued edits into its edits dataset, then its pipeline's latest version started: merge, then generation. Returns
    // once Forge has the build; its jobs run on the agent. A user needs write on the object type; the listeners and the
    // schedule start it as Holocron's account, which does the work either way.
    @SecurityGate('write')
    public async startIndexation(principal: Principal, objectTypeRid: ObjectType.Rid): Promise<void> {

        const { objectType } = await this.objectTypes.get(Holocron.ACCOUNT, objectTypeRid, { includeMappingHealth: false });

        await this.drainEditQueue(objectType);
        await this.pipeline.start(objectType);
    }



    // The next generation's empty table, a login that may only INSERT into it, and its lease: what its commit or abort
    // brings back.
    @SecurityGate('write')
    public async openGeneration(principal: Principal.User, objectTypeRid: ObjectType.Rid): Promise<Holocron.Generation.Open.Response> {

        const jobRid = this.requireJob(principal);

        const { objectType } = await this.objectTypes.get(principal, objectTypeRid);

        return this.objectDatabase.openGeneration(objectType, jobRid);
    }



    // The lease's generation goes live, built from its source dataset, with the edits made while it was built: its
    // pipeline indexed.
    @SecurityGate('write')
    public async commitGeneration(
        principal:     Principal.User,
        objectTypeRid: ObjectType.Rid,
        request:       Holocron.Generation.Commit.Request,
    ): Promise<void> {

        const { lease, source } = request;

        this.requireJob(principal);

        const { objectType } = await this.objectTypes.get(principal, objectTypeRid, { includeMappingHealth: false });

        // The keys its link types keep in its objects: what following a link backwards looks up.
        const lookupColumns = await this.linkTypes.getKeyProperties(HOLOCRON, objectTypeRid);

        // The catch-up edits: still queued, made while the run built this generation, after it drained the queue, so
        // missing from it. Read by the commit, under the family's lock, in its transaction: as the service.
        const getCatchUpEdits = () => this.editQueue.list(HOLOCRON, objectTypeRid);

        await this.objectDatabase.commitGeneration(objectType, lease, source, lookupColumns, getCatchUpEdits);
        await this.pipeline.setIndexed(objectTypeRid);
    }



    // The lease's generation dropped, and its login. Cleanup works on a type trashed meanwhile.
    @SecurityGate('write', { allowTrashed: true })
    public async abortGeneration(principal: Principal.User, objectTypeRid: ObjectType.Rid, lease: Holocron.Generation.Lease): Promise<void> {

        this.requireJob(principal);

        await this.objectDatabase.abortGeneration(objectTypeRid, lease);
    }



    // After a link type's save, for the object types it names now or did before: each one's live generation indexed on
    // the keys its link types hold now. One that fails is logged, not thrown: the save stands, and the type's next
    // generation builds them anyway.
    public async syncLookupIndexes(objectTypeRids: Iterable<ObjectType.Rid>): Promise<void> {

        for (const objectTypeRid of objectTypeRids) {
            try {
                const columns = await this.linkTypes.getKeyProperties(HOLOCRON, objectTypeRid);

                await this.objectDatabase.syncLookupIndexes(objectTypeRid, columns);
            }
            catch (error) {
                log.warning(`Couldn't sync the lookup indexes of ${objectTypeRid}: ${(error as Error).message}`);
            }
        }
    }



    public async getLiveGenerations(
        objectTypeRids: ObjectType.Rid[],
        branch:         Foundations.Branch,
    ): Promise<Record<ObjectType.Rid, LiveIndexGeneration | null>> {

        return this.objectDatabase.getLiveGenerations(objectTypeRids, branch);
    }



    // The object types a dataset backs, as Holocron's account sees them: its own. None for most datasets, which is
    // what makes it worth caching; initialize and replace invalidate it.
    @Cached(Holocron.Cache.BackedObjectTypes.getKey)
    public async listBackedBy(datasetRid: Dataset.Rid): Promise<ObjectType[]> {
        return this.objectTypes.listByBackingDataset(Holocron.ACCOUNT, datasetRid);
    }



    // A running job's token, never a person's session: its job, from the token's provenance.
    private requireJob(principal: Principal.User): Forge.Job.Rid {

        const { via, provenance } = principal;

        if (via !== 'forge-job' || provenance?.type !== 'forge-job')
            throw new ForbiddenException('Only a running job builds an index');

        return provenance.jobRid;
    }



    // The queued edits appended to the edits dataset as one version, committed before anything leaves the queue, then
    // drained. The newest, N, bounds the drain: appends to one object type commit in sequence order, so every edit up to
    // N is in. Each edit's properties are a JSON string, so one left out stays apart from one set to null. A crash
    // before the drain appends them again next run; the merge drops duplicate edit RIDs.
    private async drainEditQueue(objectType: ObjectType): Promise<void> {

        const edits = await this.editQueue.list(Holocron.ACCOUNT, objectType.rid);

        if (edits.length === 0)
            return;

        const upTo = edits[edits.length - 1].sequence;

        const path    = Holocron.FS.EditDataset.getPath(objectType.ontologyRid, objectType.rid);
        const dataset = await this.catalog.datasets.getOrCreateByReference(Holocron.ACCOUNT, path);

        const rows = edits.map(edit => ({
            ...edit,
            properties: JSON.stringify(edit.properties),
        }));

        await this.catalog.transactions
            .begin(Holocron.ACCOUNT, dataset.rid, 'append', { type: 'user-api' })
            .writeFromJsonToParquet(`edits-${upTo}.parquet`, rows)
            .commit();

        await this.editQueue.drain(Holocron.ACCOUNT, objectType.rid, upTo);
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
