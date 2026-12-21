import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { type Forge, type Foundations, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { OntologyStorageDB } from '../../ontology-storage.db';

import Generation = Ontology.Generation;

// An indexed type on a branch: whose generations these are.
export interface GenerationFamily {
    readonly resourceRid: Ontology.ObjectType.Rid | Ontology.LinkType.Rid;
    readonly branch:      Foundations.Branch;
}


@Injectable()
export class GenerationRepository extends Repository<OntologyStorageDB.Tables> {

    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async withLock<T>(
        principal: Principal.Service,
        families:  GenerationFamily[],
        work:      () => Promise<T>,
    ): Promise<T> {

        const ordered = [...families].sort(byResourceRid);

        for (const family of ordered)
            await sql`select pg_advisory_xact_lock(hashtext(${getLockName(family)}))`.execute(this.trx);

        return work();
    }



    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async getOpen(principal: Principal.Service, family: GenerationFamily): Promise<Generation | null> {
        return this.getByStatus(family, 'open');
    }



    // Take the same family locks as promotion, in the same order. Readers can share them.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async lockForRead(principal: Principal.Service, families: GenerationFamily[]): Promise<void> {

        const names = [...families].sort(byResourceRid).map(getLockName);

        await sql`
            select pg_advisory_xact_lock_shared(hashtext(name))
            from unnest(${names}::text[]) as locked(name)
        `.execute(this.trx);
    }



    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async getLiveMany(
        principal:    Principal.Service,
        resourceRids: GenerationFamily['resourceRid'][] | 'all',
        branch:       Foundations.Branch,
    ): Promise<Generation[]> {

        if (resourceRids.length === 0)
            return [];

        let query = this.trx
            .selectFrom('ontology_storage.generation')
            .selectAll()
            .where('branch', '=', branch)
            .where('status', '=', 'live');

        if (resourceRids !== 'all')
            query = query.where('resource_rid', 'in', resourceRids);

        const rows = await query.execute();

        return rows.map(OntologyStorageDB.Generation.toDomain);
    }



    // A new open generation, the type's next number: never one used before, aborted ones included.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async open(
        principal: Principal.Service,
        family:    GenerationFamily,
        jobRid:    Forge.Job.Rid,
        lease:     Generation.Lease,
    ): Promise<Generation> {

        const { last } = await this.trx
            .selectFrom('ontology_storage.generation')
            .select(eb => eb.fn.max('generation').as('last'))
            .where('resource_rid', '=', family.resourceRid)
            .where('branch', '=', family.branch)
            .executeTakeFirstOrThrow();

        const row = await this.trx
            .insertInto('ontology_storage.generation')
            .values({
                resource_rid: family.resourceRid,
                branch:       family.branch,
                generation:   (last ?? 0) + 1,
                status:       'open',
                lease,
                job_rid:      jobRid,
            })
            .returningAll()
            .executeTakeFirstOrThrow();

        return OntologyStorageDB.Generation.toDomain(row);
    }



    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async abort(principal: Principal.Service, family: GenerationFamily, generation: number): Promise<void> {

        await this.trx
            .updateTable('ontology_storage.generation')
            .set({
                status:   'aborted',
                lease:    null,
                ended_at: new Date(),
            })
            .where('resource_rid', '=', family.resourceRid)
            .where('branch', '=', family.branch)
            .where('generation', '=', generation)
            .where('status', '=', 'open')
            .execute();
    }



    // The open generation goes live, built from this source; the live one before it retires.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async goLive(
        principal:  Principal.Service,
        family:     GenerationFamily,
        generation: number,
        source:     Generation.Source,
    ): Promise<number | undefined> {

        const now = new Date();

        const retired = await this.trx
            .updateTable('ontology_storage.generation')
            .set({
                status:   'retired',
                ended_at: now,
            })
            .where('resource_rid', '=', family.resourceRid)
            .where('branch', '=', family.branch)
            .where('status', '=', 'live')
            .returning('generation')
            .executeTakeFirst();

        await this.trx
            .updateTable('ontology_storage.generation')
            .set({
                status:             'live',
                lease:              null,
                source_dataset_rid: source.datasetRid,
                source_sequence:    source.sequence,
                committed_at:       now,
            })
            .where('resource_rid', '=', family.resourceRid)
            .where('branch', '=', family.branch)
            .where('generation', '=', generation)
            .where('status', '=', 'open')
            .execute();

        return retired?.generation;
    }



    private async getByStatus(family: GenerationFamily, status: Generation.Status): Promise<Generation | null> {

        const row = await this.trx
            .selectFrom('ontology_storage.generation')
            .selectAll()
            .where('resource_rid', '=', family.resourceRid)
            .where('branch', '=', family.branch)
            .where('status', '=', status)
            .executeTakeFirst();

        return row ? OntologyStorageDB.Generation.toDomain(row) : null;
    }
}



// The order types are locked in, the same for every caller.
function byResourceRid(a: GenerationFamily, b: GenerationFamily): number {
    return a.resourceRid.localeCompare(b.resourceRid);
}



// Keep the advisory lock shared with jobs that started before the schema move.
const getLockName = (family: GenerationFamily) => `holocron.generation:${family.resourceRid}:${family.branch}`;
