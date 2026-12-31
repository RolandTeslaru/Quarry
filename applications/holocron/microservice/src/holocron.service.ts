import { ConflictException, HttpException, Injectable } from '@nestjs/common';
import { type Dataset, Foundations, Holocron, Ontology } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { DatasetService } from '@quarry/datasets-microservice';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { CacheService, Cached } from '@quarry/platform-kernel/infra/cache';
import { Sweep } from '@quarry/platform-kernel/infra/sweep';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { OntologySemanticService } from '@quarry/ontology-semantic-microservice';
import { PipelineService } from './services/pipeline/pipeline.service';

import Generation = Ontology.Generation;
import ObjectType = Ontology.ObjectType;

const HOLOCRON = Principal.SELF('holocron');

const log = System.log.withContext('Holocron');

@Injectable()
export class HolocronService {

    public constructor(
        private readonly semantic:   OntologySemanticService,
        private readonly storage:    OntologyStorageService,
        private readonly gatekeeper: GatekeeperService,
        private readonly datasets:   DatasetService,
        private readonly pipeline:   PipelineService,
        private readonly cache:      CacheService,
    ) {}



    // ── Pipelines ────────────────────────────────────────────────────────────────────────────────────────────────────

    public async createOrReplacePipeline(objectTypeRid: ObjectType.Rid, before: ObjectType | null): Promise<void> {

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

                log.error(`Initialization failed for ${objectTypeRid}`, {
                    error: String(error),
                });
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



    // ── Indexation ───────────────────────────────────────────────────────────────────────────────────────────────────

    @SecurityGate('write')
    public async startObjectTypeIndexation(principal: Principal, objectTypeRid: ObjectType.Rid): Promise<void> {

        const { objectType } = await this.semantic.objectTypes.get(HOLOCRON, objectTypeRid, {
            includeMappingHealth: false,
        });

        if (objectType.initialization !== 'initialized')
            throw new ConflictException('Initialize this object type before starting indexation');

        await this.drainEditQueue(objectType);
        await this.pipeline.start(objectType);
    }



    // One busy object type must not hold up the others.
    @Sweep(Holocron.Sweep.EditQueues.Definition)
    public async sweepEditQueues(): Promise<Holocron.Sweep.EditQueues.Result> {

        const objectTypeRids = await this.storage.editQueue.listQueuedObjectTypes(HOLOCRON);

        let started = 0;
        let failed  = 0;

        for (const objectTypeRid of objectTypeRids) {
            try {
                await this.startObjectTypeIndexation(Holocron.ACCOUNT, objectTypeRid);

                started += 1;
            }
            catch (error) {
                const reason = error instanceof Error ? error.message : String(error);

                failed += 1;

                log.warning(`Couldn't index ${objectTypeRid} for its queued edits`, { error: reason });
            }
        }

        return {
            started,
            failed,
        };
    }



    // Most dataset updates have no backing object types.
    @Cached(Holocron.Cache.BackedObjectTypes.getKey)
    public async listObjectTypesBackedBy(datasetRid: Dataset.Rid): Promise<ObjectType[]> {
        return this.semantic.objectTypes.getAllInitializedByDataset(Holocron.ACCOUNT, datasetRid);
    }



    // ── Live indexes ─────────────────────────────────────────────────────────────────────────────────────────────────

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



    // ── Helpers ──────────────────────────────────────────────────────────────────────────────────────────────────────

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
}
