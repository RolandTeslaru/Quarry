import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { type Forge, type Foundations, Holocron, type Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { HolocronDB } from '../holocron.db';

import Generation = Holocron.Generation;

// An indexed type on a branch: whose generations these are.
export interface GenerationKey {
    readonly resourceRid: Ontology.ObjectType.Rid | Ontology.LinkType.Rid;
    readonly branch:      Foundations.Branch;
}


// holocron.generation, in the main database: each indexed type's generations (Holocron.Generation). GenerationService's.
// The rest join withLock's transaction when called inside its `work`.
@Injectable()
export class GenerationRepository extends Repository<HolocronDB.Tables> {

    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async withLock<T>(principal: Principal.Service, keys: GenerationKey[], work: () => Promise<T>): Promise<T> {

        const ordered = [...keys].sort(byResourceRid);

        for (const key of ordered)
            await sql`select pg_advisory_xact_lock(hashtext(${getLockName(key)}))`.execute(this.trx);

        return work();
    }



    // Null if none is open.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async getOpen(principal: Principal.Service, key: GenerationKey): Promise<Generation | null> {
        return this.getByStatus(key, 'open');
    }



    // Each type's live generation on the branch; a type never indexed is left out.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async getLiveMany(
        principal:    Principal.Service,
        resourceRids: GenerationKey['resourceRid'][],
        branch:       Foundations.Branch,
    ): Promise<Generation[]> {

        if (resourceRids.length === 0)
            return [];

        const rows = await this.trx
            .selectFrom('holocron.generation')
            .selectAll()
            .where('resource_rid', 'in', resourceRids)
            .where('branch', '=', branch)
            .where('status', '=', 'live')
            .execute();

        return rows.map(HolocronDB.Generation.toDomain);
    }



    // A new open generation, the type's next number: never one used before, aborted ones included.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async open(principal: Principal.Service, key: GenerationKey, jobRid: Forge.Job.Rid, lease: Generation.Lease): Promise<Generation> {

        const { last } = await this.trx
            .selectFrom('holocron.generation')
            .select(eb => eb.fn.max('generation').as('last'))
            .where('resource_rid', '=', key.resourceRid)
            .where('branch', '=', key.branch)
            .executeTakeFirstOrThrow();

        const row = await this.trx
            .insertInto('holocron.generation')
            .values({
                resource_rid: key.resourceRid,
                branch:       key.branch,
                generation:   (last ?? 0) + 1,
                status:       'open',
                lease,
                job_rid:      jobRid,
            })
            .returningAll()
            .executeTakeFirstOrThrow();

        return HolocronDB.Generation.toDomain(row);
    }



    // The open generation aborted: its lease no longer answers.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async abort(principal: Principal.Service, key: GenerationKey, generation: number): Promise<void> {

        await this.trx
            .updateTable('holocron.generation')
            .set({ status: 'aborted', lease: null, ended_at: new Date() })
            .where('resource_rid', '=', key.resourceRid)
            .where('branch', '=', key.branch)
            .where('generation', '=', generation)
            .where('status', '=', 'open')
            .execute();
    }



    // The open generation goes live, built from this source; the live one before it retires.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async goLive(
        principal:  Principal.Service,
        key:        GenerationKey,
        generation: number,
        source:     Generation.Source,
    ): Promise<void> {

        const now = new Date();

        await this.trx
            .updateTable('holocron.generation')
            .set({ status: 'retired', ended_at: now })
            .where('resource_rid', '=', key.resourceRid)
            .where('branch', '=', key.branch)
            .where('status', '=', 'live')
            .execute();

        await this.trx
            .updateTable('holocron.generation')
            .set({
                status:             'live',
                lease:              null,
                source_dataset_rid: source.datasetRid,
                source_sequence:    source.sequence,
                committed_at:       now,
            })
            .where('resource_rid', '=', key.resourceRid)
            .where('branch', '=', key.branch)
            .where('generation', '=', generation)
            .where('status', '=', 'open')
            .execute();
    }



    private async getByStatus(key: GenerationKey, status: Generation.Status): Promise<Generation | null> {

        const row = await this.trx
            .selectFrom('holocron.generation')
            .selectAll()
            .where('resource_rid', '=', key.resourceRid)
            .where('branch', '=', key.branch)
            .where('status', '=', status)
            .executeTakeFirst();

        return row ? HolocronDB.Generation.toDomain(row) : null;
    }
}



// The order types are locked in, the same for every caller.
function byResourceRid(a: GenerationKey, b: GenerationKey): number {
    return a.resourceRid.localeCompare(b.resourceRid);
}

const getLockName = (key: GenerationKey) => `holocron.generation:${key.resourceRid}:${key.branch}`;
