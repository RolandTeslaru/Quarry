import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable } from '@nestjs/common';
import { Forge, Foundations, Holocron, Ontology } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ForgeService } from '@quarry/forge-microservice';
import type { GenerationKey } from '../generation/generation.repository';
import { GenerationService } from '../generation/generation.service';
import { type FamilyEdits, type TableFamily, TabularIndexRepository } from './tabular/tabular-index.repository';

import Edit = Ontology.Edit;
import Generation = Holocron.Generation;
import Lease = Holocron.Generation.Lease;
import ObjectType = Ontology.ObjectType;
import Property = Ontology.Property;

// It works on its index server as the service: whoever asked was checked first, by HolocronService.
const OBJECT_DATABASE = Principal.SELF('holocron.object-database');

// Builds run on main until object types have other branches.
const BRANCH = Foundations.MAIN_BRANCH;

const log = System.log.withContext('Holocron');

// A live generation, as its readers see it: which, and the job that built it.
export interface LiveIndexGeneration {
    readonly generation: number;
    readonly jobRid:     Forge.Job.Rid;
}


// Holocron's object database: each object type's index, one kind each (tabular now), and its generations
// (docs/design/holocron.md §5). Which generation is live and which is open, with its lease, are GenerationService's,
// in the main database; the index server holds the tables. Every step below takes the type's family lock there first.
//
//   openGeneration      the type's next generation: a new number, its empty table, a login that may only INSERT into
//                       it, and a lease. An open generation still there is one given up on: replaced.
//   commitGeneration    the lease's generation goes live, with the edits made while it was built; the old one dropped.
//   abortGeneration     the lease's generation dropped, and its login.
//   applyEdits          an action's edits on each object type's live generation, at once, in one transaction.
//   syncLookupIndexes   the live generation's lookup indexes made these columns, when a link type changes.
//   getLiveGenerations  each object type's live generation, and the job that built it.
//
// A commit or an abort whose lease isn't the open generation's (replaced since, or ended) is a 409 and changes nothing:
// a load Forge gave up on can't land.
@Injectable()
export class ObjectDatabaseService {

    constructor(
        private readonly generations: GenerationService,
        private readonly tabular:     TabularIndexRepository,
        private readonly forge:       ForgeService,
    ) {}



    public async openGeneration(objectType: ObjectType, jobRid: Forge.Job.Rid): Promise<Holocron.API.Generation.Open.Response> {

        const key    = this.getKey(objectType.rid);
        const family = this.getFamily(objectType.rid);

        return this.generations.withLock([key], async () => {

            const open = await this.generations.getOpen(key);

            if (open)
                await this.replace(key, family, open, jobRid);

            const lease  = randomUUID();
            const opened = await this.generations.open(key, jobRid, lease);

            await this.tabular.createGeneration(OBJECT_DATABASE, family, opened.generation, objectType.primaryKey, this.getColumns(objectType));

            const connection = await this.tabular.createLoaderRole(OBJECT_DATABASE, family, opened.generation);

            return { ...connection, lease };
        });
    }



    // The catch-up edits are those its merged dataset lacks: made after its run drained the queue. Read under the
    // family's lock, so none slips in between the read and the swap. The lookup columns get a Postgres index each: the
    // keys its link types keep in its objects.
    public async commitGeneration(
        objectType:      ObjectType,
        lease:           Lease,
        source:          Generation.Source,
        lookupColumns:   Property.ApiName[],
        getCatchUpEdits: () => Promise<Edit[]>,
    ): Promise<void> {

        const key    = this.getKey(objectType.rid);
        const family = this.getFamily(objectType.rid);

        const committed = await this.generations.withLock([key], async () => {

            const open         = await this.requireOpen(key, lease);
            const catchUpEdits = await getCatchUpEdits();

            await this.tabular.prepareGeneration(OBJECT_DATABASE, family, open.generation, objectType.primaryKey, catchUpEdits, lookupColumns);
            await this.generations.goLive(key, open.generation, source);

            return open.generation;
        });

        await this.tabular.dropOthers(OBJECT_DATABASE, family, committed);
    }



    public async abortGeneration(objectTypeRid: ObjectType.Rid, lease: Lease): Promise<void> {

        const key    = this.getKey(objectTypeRid);
        const family = this.getFamily(objectTypeRid);

        await this.generations.withLock([key], async () => {

            const open = await this.requireOpen(key, lease);

            await this.end(key, family, open);
        });
    }



    // Every object type's edits on its live generation, in one transaction: a read sees the whole action or none of it.
    // A type never indexed has none: its first build takes its edits in. The edit queue keeps them all the same: the
    // next indexation takes them into the merged dataset.
    public async applyEdits(objectTypes: Record<ObjectType.Rid, ObjectType>, edits: Edit[]): Promise<void> {

        const objectTypeRids = Foundations.getKeys(objectTypes);
        const keys           = objectTypeRids.map(rid => this.getKey(rid));

        await this.generations.withLock(keys, async () => {

            const live = await this.generations.getLive(objectTypeRids, BRANCH);

            const families: FamilyEdits[] = live.map(generation => {
                const objectType = objectTypes[generation.resourceRid as ObjectType.Rid];

                return {
                    family:           this.getFamily(objectType.rid),
                    generation:       generation.generation,
                    primaryKeyColumn: objectType.primaryKey,
                    edits:            edits.filter(edit => edit.objectTypeRid === objectType.rid),
                };
            });

            await this.tabular.applyEdits(OBJECT_DATABASE, families);
        });
    }



    // Without the family lock: the indexes build beside the table's reads and actions, which the lock would hold up. A
    // type never indexed has nothing to sync: its first commit builds them.
    public async syncLookupIndexes(objectTypeRid: ObjectType.Rid, columns: Property.ApiName[]): Promise<void> {

        const [live] = await this.generations.getLive([objectTypeRid], BRANCH);

        if (!live)
            return;

        await this.tabular.syncLookupIndexes(OBJECT_DATABASE, this.getFamily(objectTypeRid), live.generation, columns);
    }



    // Null for an object type never indexed on the branch.
    public async getLiveGenerations(
        objectTypeRids: ObjectType.Rid[],
        branch:         Foundations.Branch,
    ): Promise<Record<ObjectType.Rid, LiveIndexGeneration | null>> {

        const live = await this.generations.getLive(objectTypeRids, branch);
        const byRid: Record<ObjectType.Rid, LiveIndexGeneration | null> = {};

        for (const objectTypeRid of objectTypeRids)
            byRid[objectTypeRid] = null;

        for (const generation of live)
            byRid[generation.resourceRid as ObjectType.Rid] = {
                generation: generation.generation,
                jobRid:     generation.jobRid,
            };

        return byRid;
    }



    // An open generation the next open found: its job given up on, since Forge's output lock keeps two builds of a type
    // apart. Another job still running means that broke: refused, loudly. Otherwise ended, its load cut off.
    private async replace(key: GenerationKey, family: TableFamily, open: Generation, jobRid: Forge.Job.Rid): Promise<void> {

        if (open.jobRid !== jobRid) {
            const opener = await this.forge.getJob(OBJECT_DATABASE, open.jobRid);

            if (Forge.Job.UNFINISHED.includes(opener.status))
                throw new ConflictException(`Generation ${open.generation} of ${key.resourceRid} is still being built by ${opener.rid}`);
        }

        await this.end(key, family, open);

        log.warning(`Replaced generation ${open.generation} of ${key.resourceRid}, opened by ${open.jobRid}`);
    }



    // Aborted, its lease retired; its login refused, then its sessions ended, its table and login dropped.
    private async end(key: GenerationKey, family: TableFamily, open: Generation): Promise<void> {

        await this.generations.abort(key, open.generation);
        await this.tabular.refuseLoader(OBJECT_DATABASE, family, open.generation);
        await this.tabular.dropGeneration(OBJECT_DATABASE, family, open.generation);
    }



    // 409 unless this lease's generation is the open one.
    private async requireOpen(key: GenerationKey, lease: Lease): Promise<Generation> {

        const open = await this.generations.getOpen(key);

        if (!open || open.lease !== lease)
            throw new ConflictException(`This generation of ${key.resourceRid} isn't open any more: another open replaced it, or it ended`);

        return open;
    }



    private getKey(objectTypeRid: ObjectType.Rid): GenerationKey {
        return { resourceRid: objectTypeRid, branch: BRANCH };
    }



    private getFamily(objectTypeRid: ObjectType.Rid): TableFamily {
        return { resourceRid: objectTypeRid, branch: BRANCH, prefix: 'ot' };
    }



    private getColumns(objectType: ObjectType): Record<Property.ApiName, Property.Type> {
        return Object.fromEntries(
            Foundations.getEntries(objectType.properties).map(([apiName, property]) => [apiName, property.type]),
        );
    }
}
