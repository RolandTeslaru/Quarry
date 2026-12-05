import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { type Dataset, Forge, type Identity, type Library } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireAffected } from '@quarry/platform-kernel/db/errors';
import { isLive } from '@quarry/platform-kernel/db/liveness';
import { AllowTrashed, Repository, Transactional } from '@quarry/platform-kernel/db/repository';
import { json } from '@quarry/platform-kernel/db/table';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { ForgeDB } from '../../forge.db';

import Schedule = Forge.Schedule;

/** What a schedule's definition is: what creating sets and replacing changes. */
export type ScheduleDefinition = Forge.API.Schedule.Replace.Request;

const SCHEDULE_COLUMNS = [
    's.trigger',
    's.target',
    's.force_build',
    's.failure_strategy',
    's.owner_rid',
    's.paused',
    's.last_firing',
] as const;


/** forge.schedule (and its library row). */
@Injectable()
export class ScheduleRepository extends Repository(ForgeDB.database) {

    constructor(
        readonly resources: ResourceRepository,       // @EnsureResource's
    ) {
        super();
    }



    /** Library row (via @EnsureResource) and schedule row, in one transaction. */
    @Transactional()
    @EnsureResource('schedule')
    public async create(principal: Principal, values: ScheduleDefinition & {
        rid:         Schedule.Rid;
        name:        string;
        description: string | null;
        parentRid:   Library.Resource.Rid;
        ownerRid:    Identity.User.Rid;
    }): Promise<Forge.Schedule> {
        const row = await this.trx
            .insertInto('forge.schedule')
            .values({
                rid:              values.rid,
                trigger:          json(values.trigger),
                target:           json(values.target),
                force_build:      values.forceBuild,
                failure_strategy: json(values.failureStrategy),
                owner_rid:        values.ownerRid,
            })
            .returningAll()
            .executeTakeFirstOrThrow();

        return ForgeDB.Schedule.toDomain(row, this.resource);
    }



    // Live, and the principal may read it (RLS); null otherwise: trashed is a null here, not @Transactional's 404.
    @Transactional()
    public async get(principal: Principal, @AllowTrashed() rid: Schedule.Rid): Promise<Forge.Schedule | null> {
        const row = await this.selectJoined()
            .where('s.rid', '=', rid)
            .where(isLive('r.rid'))
            .executeTakeFirst();

        return row ? ForgeDB.Schedule.fromJoined(row) : null;
    }



    /** The live schedules the principal can read, by name; with a resource, those that build it or fire on it. */
    @Transactional()
    public async list(principal: Principal, filter: Forge.API.Schedule.List.Query): Promise<Forge.Schedule[]> {
        let query = this.selectJoined()
            .where(isLive('r.rid'))
            .orderBy(eb => eb.fn('lower', ['r.name']));

        if (filter.resourceRid)
            query = query.where(eb => eb.or([
                sql<boolean>`s.target -> 'resourceRids' ? ${filter.resourceRid}`,
                sql<boolean>`s.trigger -> 'datasetRids' ? ${filter.resourceRid}`,
            ]));

        const rows = await query.execute();

        return rows.map(ForgeDB.Schedule.fromJoined);
    }



    /** Its trigger, target and options replaced; its owner, pause and last firing kept. */
    @Transactional()
    public async replace(principal: Principal, rid: Schedule.Rid, definition: ScheduleDefinition): Promise<Forge.Schedule> {
        requireAffected(await this.trx
            .updateTable('forge.schedule')
            .set({
                trigger:          json(definition.trigger),
                target:           json(definition.target),
                force_build:      definition.forceBuild,
                failure_strategy: json(definition.failureStrategy),
            })
            .where('rid', '=', rid)
            .executeTakeFirst());

        return this.getChanged(rid);
    }



    @Transactional()
    public async setPaused(principal: Principal, rid: Schedule.Rid, paused: boolean): Promise<Forge.Schedule> {
        requireAffected(await this.trx
            .updateTable('forge.schedule')
            .set({ paused })
            .where('rid', '=', rid)
            .executeTakeFirst());

        return this.getChanged(rid);
    }



    // The firing's outcome, written as the service: whoever's build it started, the schedule records it.
    @Transactional('service')
    public async recordFiring(
        principal: Principal.Service,
        rid:       Schedule.Rid,
        firing:    Forge.Schedule.Firing,
    ): Promise<Forge.Schedule> {
        requireAffected(await this.trx
            .updateTable('forge.schedule')
            .set({ last_firing: json(firing) })
            .where('rid', '=', rid)
            .executeTakeFirst());

        return this.getChanged(rid);
    }



    /** Every live time-triggered schedule that isn't paused: the timers Redis should hold. */
    @Transactional('service')
    public async listTimeTriggered(principal: Principal.Service): Promise<Forge.Schedule[]> {
        const rows = await this.selectJoined()
            .where(sql<boolean>`s.trigger ->> 'type' = 'time'`)
            .where('s.paused', '=', false)
            .where(isLive('r.rid'))
            .execute();

        return rows.map(ForgeDB.Schedule.fromJoined);
    }



    /** Every live schedule that isn't paused and fires on this event on this dataset. */
    @Transactional('service')
    public async listTriggeredBy(
        principal:  Principal.Service,
        event:      Forge.Schedule.Trigger.Event,
        datasetRid: Dataset.Rid,
    ): Promise<Forge.Schedule[]> {
        const rows = await this.selectJoined()
            .where(sql<boolean>`s.trigger ->> 'event' = ${event}`)
            .where(sql<boolean>`s.trigger -> 'datasetRids' ? ${datasetRid}`)
            .where('s.paused', '=', false)
            .where(isLive('r.rid'))
            .execute();

        return rows.map(ForgeDB.Schedule.fromJoined);
    }



    // Its builds keep its RID: they point at its Library row, the tombstone. Gone already is fine: a purge may run twice.
    @Transactional('service')
    public async delete(principal: Principal.Service, @AllowTrashed() rid: Schedule.Rid): Promise<void> {
        await this.trx
            .deleteFrom('forge.schedule')
            .where('rid', '=', rid)
            .execute();
    }



    // Read back in the transaction that just changed it.
    private async getChanged(rid: Schedule.Rid): Promise<Forge.Schedule> {
        const row = await this.selectJoined()
            .where('s.rid', '=', rid)
            .executeTakeFirstOrThrow();

        return ForgeDB.Schedule.fromJoined(row);
    }



    private selectJoined() {
        return this.trx
            .selectFrom('forge.schedule as s')
            .innerJoin('library.resource as r', 'r.rid', 's.rid')
            .selectAll('r')
            .select(SCHEDULE_COLUMNS);
    }
}
