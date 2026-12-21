import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Forge, Foundations, Ontology } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { afterCommit } from '@quarry/platform-kernel/db/transactional';
import { Sweep, SweepService } from '@quarry/platform-kernel/infra/sweep';
import { EditQueueService } from '../edit-queue/edit-queue.service';
import { TabularService } from '../tabular/tabular.service';
import { type GenerationFamily, GenerationRepository } from './generation.repository';

import Edit               = Ontology.Edit;
import Generation         = Ontology.Generation;
import Lease              = Ontology.Generation.Lease;
import ObjectType         = Ontology.ObjectType;
import Property           = Ontology.Property;
import RetiredGenerations = Ontology.Sweep.RetiredGenerations;

const GENERATIONS = Principal.SELF('ontology-storage.generations');
const BRANCH      = Foundations.MAIN_BRANCH;

const log = System.log.withContext('OntologyStorage.Generations');


// Coordinates generation changes and live edits under the same lock so a switch cannot lose an edit.
@Injectable()
export class GenerationService {

    public constructor(
        private readonly repository: GenerationRepository,
        private readonly editQueue:  EditQueueService,
        private readonly tabular:    TabularService,
        private readonly sweeps:     SweepService,
    ) {}



    // ── Generations ──────────────────────────────────────────────────────────────────────────────────────────────────

    public async open(
        objectType:        ObjectType,
        jobRid:            Forge.Job.Rid,
        assertReplaceable: (open: Generation.Meta) => Promise<void>,
    ): Promise<Generation.Open.Response> {

        const family = getFamily(objectType.rid);

        return this.withLock([family], async () => {

            const open = await this.repository.getOpen(GENERATIONS, family);

            if (open) {
                await assertReplaceable(open);
                await this.abortOpen(family, open.generation);

                log.warning(`Replaced generation ${open.generation} of ${family.resourceRid}, opened by ${open.jobRid}`);
            }

            const lease  = randomUUID();
            const opened = await this.repository.open(GENERATIONS, family, jobRid, lease);

            const columns = Object.fromEntries(
                Object.entries(objectType.properties).map(([apiName, property]) => [
                    apiName,
                    property.type,
                ]),
            );

            const connection = await this.tabular.createTable(
                GENERATIONS,
                family,
                opened.generation,
                objectType.primaryKey,
                columns,
            );

            return {
                ...connection,
                lease,
            };
        });
    }



    public async commit(
        objectType:    ObjectType,
        lease:         Lease,
        source:        Generation.Source,
        lookupColumns: Property.ApiName[],
    ): Promise<void> {

        const family = getFamily(objectType.rid);

        // Populate the private generation while edits can still reach the live one.
        const loading = await this.requireOpen(family, lease);

        await this.tabular.populateSearch(GENERATIONS, family, loading.generation);

        // Verify the lease under the lock before applying late edits and promoting.
        await this.withLock([family], async () => {

            const open         = await this.requireOpen(family, lease);
            const catchUpEdits = await this.editQueue.list(GENERATIONS, objectType.rid);

            await this.tabular.prepareTable(
                GENERATIONS,
                family,
                open.generation,
                objectType.primaryKey,
                catchUpEdits,
                lookupColumns,
            );

            const retired = await this.repository.goLive(GENERATIONS, family, open.generation, source);

            if (retired !== undefined)
                afterCommit(GENERATIONS, RetiredGenerations.Definition.name, () => {
                    this.sweeps.ping(RetiredGenerations.Definition);
                });
        });
    }



    public async abort(objectTypeRid: ObjectType.Rid, lease: Lease): Promise<void> {

        const family = getFamily(objectTypeRid);

        await this.withLock([family], async () => {

            const open = await this.requireOpen(family, lease);

            await this.abortOpen(family, open.generation);
        });
    }



    // ── Live indexes ─────────────────────────────────────────────────────────────────────────────────────────────────

    // A type without a live generation receives its queued edits on the first build.
    public async applyEdits(objectTypes: Record<ObjectType.Rid, ObjectType>, edits: Edit[]): Promise<void> {

        const objectTypeRids = Foundations.getKeys(objectTypes);
        const families       = objectTypeRids.map(getFamily);

        await this.withLock(families, async () => {

            const live = await this.getLiveMany(objectTypeRids);

            const familyEdits = live.map(generation => {
                const objectType = objectTypes[generation.resourceRid as ObjectType.Rid];

                return {
                    family:           getFamily(objectType.rid),
                    generation:       generation.generation,
                    primaryKeyColumn: objectType.primaryKey,
                    edits:            edits.filter(edit => edit.objectTypeRid === objectType.rid),
                };
            });

            await this.tabular.applyEdits(GENERATIONS, familyEdits);
        });
    }



    // Concurrent index creation must not hold up actions on this type.
    public async syncLookupIndexes(objectTypeRid: ObjectType.Rid, columns: Property.ApiName[]): Promise<void> {

        const [live] = await this.getLiveMany([objectTypeRid]);

        if (!live)
            return;

        const family = getFamily(objectTypeRid);

        await this.tabular.syncLookupIndexes(GENERATIONS, family, live.generation, columns);
    }



    // The calling transaction holds these locks until the tabular read finishes.
    @Transactional()
    public async getLiveForRead(
        objectTypeRids: ObjectType.Rid[],
    ): Promise<Record<ObjectType.Rid, Generation.Meta | null>> {

        const families = objectTypeRids.map(getFamily);

        await this.repository.lockForRead(GENERATIONS, families);

        return this.getLive(objectTypeRids, BRANCH);
    }



    public async getLive(
        objectTypeRids: ObjectType.Rid[],
        branch:         Foundations.Branch,
    ): Promise<Record<ObjectType.Rid, Generation.Meta | null>> {

        const live = await this.getLiveMany(objectTypeRids, branch);

        const byRid: Record<ObjectType.Rid, Generation.Meta | null> = {};

        for (const objectTypeRid of objectTypeRids)
            byRid[objectTypeRid] = null;

        for (const generation of live)
            byRid[generation.resourceRid as ObjectType.Rid] = {
                generation: generation.generation,
                jobRid:     generation.jobRid,
            };

        return byRid;
    }



    // ── Sweeps ───────────────────────────────────────────────────────────────────────────────────────────────────────

    @Sweep(RetiredGenerations.Definition)
    public async sweepRetiredGenerations(): Promise<RetiredGenerations.Result> {

        const live = await this.getLiveMany('all');

        return this.tabular.dropOlderTables(GENERATIONS, live);
    }



    // ── Helpers ──────────────────────────────────────────────────────────────────────────────────────────────────────

    @Transactional()
    private async withLock<T>(families: GenerationFamily[], work: () => Promise<T>): Promise<T> {
        return this.repository.withLock(GENERATIONS, families, work);
    }



    @Transactional()
    private async getLiveMany(objectTypeRids: ObjectType.Rid[] | 'all', branch = BRANCH): Promise<Generation[]> {
        return this.repository.getLiveMany(GENERATIONS, objectTypeRids, branch);
    }



    private async abortOpen(family: GenerationFamily, generation: number): Promise<void> {

        await this.repository.abort(GENERATIONS, family, generation);
        await this.tabular.dropTable(GENERATIONS, family, generation);
    }



    @Transactional()
    private async requireOpen(family: GenerationFamily, lease: Lease): Promise<Generation> {

        const open = await this.repository.getOpen(GENERATIONS, family);

        if (!open || open.lease !== lease) {
            const message = `This generation of ${family.resourceRid} isn't open any more: `
                          + 'another open replaced it, or it ended';

            throw new ConflictException(message);
        }

        return open;
    }
}



function getFamily(objectTypeRid: ObjectType.Rid): GenerationFamily {
    return {
        resourceRid: objectTypeRid,
        branch:      BRANCH,
    };
}
