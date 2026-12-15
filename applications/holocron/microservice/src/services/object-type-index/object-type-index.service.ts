import { ConflictException, ForbiddenException, HttpException, Injectable } from '@nestjs/common';
import { type Dataset, Forge, Foundations, Holocron, Ontology } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { DatasetService } from '@quarry/datasets-microservice';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { CacheService, Cached } from '@quarry/platform-kernel/infra/cache';
import { ForgeService } from '@quarry/forge-microservice';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { OntologySemanticService } from '@quarry/ontology-semantic-microservice';
import { PipelineService } from '../pipeline/pipeline.service';

import Generation = Ontology.Generation;
import ObjectType = Ontology.ObjectType;

const HOLOCRON = Principal.SELF('holocron');

const log = System.log.withContext('Holocron');


@Injectable()
export class ObjectTypeIndexService {

    public constructor(
        private readonly semantic:   OntologySemanticService,
        private readonly gatekeeper: GatekeeperService,
        private readonly datasets:   DatasetService,
        private readonly pipeline:   PipelineService,
        private readonly storage:    OntologyStorageService,
        private readonly forge:      ForgeService,
        private readonly cache:      CacheService,
    ) {}



    // ── Pipelines ────────────────────────────────────────────────────────────────────────────────────────────────────

    public async updatePipeline(objectTypeRid: ObjectType.Rid, before: ObjectType | null): Promise<void> {

        // Holocron's account only receives its grants during initialization.
        const { objectType } = await this.semantic.objectTypes.get(HOLOCRON, objectTypeRid, {
            includeMappingHealth: false,
        });

        if (before)
            this.cache.invalidate(Holocron.Cache.BackedObjectTypes.getKey(before.backingDatasetRid));

        if (objectType.initialization === 'pending') {
            let failure: string | null = null;

            try {
                await this.ensureGrants(objectType);
                await this.pipeline.initialize(objectType);
            }
            catch (error) {
                failure = 'Could not set up the indexing pipeline. Retry initialization.';

                if (error instanceof HttpException && error.getStatus() < 500)
                    failure = error.message;

                log.error(`Initialization failed for ${objectTypeRid}`, { error: String(error) });
            }

            await this.semantic.objectTypes.finishInitialization(HOLOCRON, objectTypeRid, failure);
        }
        else if (before && objectType.initialization === 'initialized') {
            await this.ensureGrants(objectType);
            await this.pipeline.createReplacement(before, objectType);
        }

        this.cache.invalidate(Holocron.Cache.BackedObjectTypes.getKey(objectType.backingDatasetRid));
    }



    @SecurityGate('read')
    public async getPipeline(principal: Principal, objectTypeRid: ObjectType.Rid): Promise<Holocron.Pipeline | null> {
        return this.pipeline.get(objectTypeRid);
    }



    @SecurityGate('write')
    public async startIndexation(principal: Principal, objectTypeRid: ObjectType.Rid): Promise<void> {

        const { objectType } = await this.semantic.objectTypes.get(HOLOCRON, objectTypeRid, {
            includeMappingHealth: false,
        });

        if (objectType.initialization !== 'initialized')
            throw new ConflictException('Initialize this object type before starting indexation');

        await this.drainEditQueue(objectType);
        await this.pipeline.start(objectType);
    }



    // ── Generations ──────────────────────────────────────────────────────────────────────────────────────────────────

    @SecurityGate('write')
    public async openGeneration(
        principal:     Principal.User,
        objectTypeRid: ObjectType.Rid,
    ): Promise<Generation.Open.Response> {

        const jobRid = this.requireJob(principal);

        const { objectType } = await this.semantic.objectTypes.get(principal, objectTypeRid);

        // The previous job must be checked while Storage holds the generation lock.
        const assertReplaceable = async (open: Generation.Meta) => {

            if (open.jobRid === jobRid)
                return;

            const opener = await this.forge.jobs.get(HOLOCRON, open.jobRid);

            if (Forge.Job.UNFINISHED.includes(opener.status)) {
                const message = `Generation ${open.generation} of ${objectTypeRid} is still being built by ${opener.rid}`;

                throw new ConflictException(message);
            }
        };

        return this.storage.generations.open(objectType, jobRid, assertReplaceable);
    }



    @SecurityGate('write')
    public async commitGeneration(
        principal:     Principal.User,
        objectTypeRid: ObjectType.Rid,
        request:       Generation.Commit.Request,
    ): Promise<void> {

        const { lease, source } = request;

        this.requireJob(principal);

        const { objectType } = await this.semantic.objectTypes.get(principal, objectTypeRid, {
            includeMappingHealth: false,
        });

        const lookupColumns = await this.semantic.linkTypes.getKeyProperties(HOLOCRON, objectTypeRid);

        await this.storage.generations.commit(objectType, lease, source, lookupColumns);

        await this.pipeline.setIndexed(objectTypeRid);
    }



    @SecurityGate('write', { allowTrashed: true })
    public async abortGeneration(
        principal:     Principal.User,
        objectTypeRid: ObjectType.Rid,
        lease:         Generation.Lease,
    ): Promise<void> {

        this.requireJob(principal);

        await this.storage.generations.abort(objectTypeRid, lease);
    }



    // ── Indexes ──────────────────────────────────────────────────────────────────────────────────────────────────────

    public async syncLookupIndexes(objectTypeRids: Iterable<ObjectType.Rid>): Promise<void> {

        for (const objectTypeRid of objectTypeRids) {
            const columns = await this.semantic.linkTypes.getKeyProperties(HOLOCRON, objectTypeRid);

            await this.storage.generations.syncLookupIndexes(objectTypeRid, columns);
        }
    }



    public async getLiveGenerations(
        objectTypeRids: ObjectType.Rid[],
        branch:         Foundations.Branch,
    ): Promise<Record<ObjectType.Rid, Generation.Meta | null>> {

        return this.storage.generations.getLive(objectTypeRids, branch);
    }



    // Most dataset updates have no backing object types.
    @Cached(Holocron.Cache.BackedObjectTypes.getKey)
    public async listBackedBy(datasetRid: Dataset.Rid): Promise<ObjectType[]> {
        return this.semantic.objectTypes.listByBackingDataset(Holocron.ACCOUNT, datasetRid);
    }



    // ── Helpers ──────────────────────────────────────────────────────────────────────────────────────────────────────

    private requireJob(principal: Principal.User): Forge.Job.Rid {

        const { via, provenance } = principal;

        if (via !== 'forge-job' || provenance?.type !== 'forge-job')
            throw new ForbiddenException('Only a running job builds an index');

        return provenance.jobRid;
    }



    private async drainEditQueue(objectType: ObjectType): Promise<void> {

        const edits = await this.storage.editQueue.list(Holocron.ACCOUNT, objectType.rid);

        if (edits.length === 0)
            return;

        // Later appends belong to the next drain.
        const upTo = edits[edits.length - 1].sequence;

        const path    = Holocron.FS.EditDataset.getPath(objectType.ontologyRid, objectType.rid);
        const dataset = await this.datasets.getOrCreateByReference(Holocron.ACCOUNT, path);

        const rows = edits.map(edit => ({
            ...edit,
            properties: JSON.stringify(edit.properties),
        }));

        await this.datasets
            .begin(Holocron.ACCOUNT, dataset.rid, 'append', { type: 'user-api' })
            .writeFromJsonToParquet(`edits-${upTo}.parquet`, rows)
            .commit();

        await this.storage.editQueue.drain(Holocron.ACCOUNT, objectType.rid, upTo);
    }



    private async ensureGrants(objectType: ObjectType): Promise<void> {

        const subject = Holocron.ACCOUNT.GrantSubject;

        // The creator may lack grant rights on the backing dataset.
        await this.gatekeeper.grantMany(HOLOCRON, [
            {
                resourceRid: objectType.backingDatasetRid,
                subject,
                role:        'viewer',
            },
            {
                resourceRid: objectType.rid,
                subject,
                role:        'editor',
            },
        ]);
    }
}
