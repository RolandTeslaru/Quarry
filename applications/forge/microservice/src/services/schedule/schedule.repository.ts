import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { type Dataset, Forge, Foundations, type Identity, Library } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireAffected } from '@quarry/platform-kernel/db/errors';
import { getContainsPattern } from '@quarry/platform-kernel/db/like';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { json } from '@quarry/platform-kernel/db/table';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { ForgeDB } from '../../forge.db';

import API        = Forge.API;
import Pagination = Foundations.Pagination;
import Resource   = Library.Resource;
import Schedule   = Forge.Schedule;

const SORTS = {
    name:      sql`lower(r.name)`,
    updatedAt: sql`r.updated_at`,
};

/** What a schedule's definition is: what creating sets and replacing changes. */
export type ScheduleDefinition = API.Schedule.Replace.Request;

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
export class ScheduleRepository extends Repository<ForgeDB.Tables> {

    constructor(
        public readonly resources: ResourceRepository,  // @EnsureResource's
    ) {
        super();
    }



    @Transactional()
    @Repository.Operation()
    @EnsureResource('schedule')
    public async create(principal: Principal, values: ScheduleDefinition & {
        rid:         Schedule.Rid;
        name:        string;
        description: string | null;
        parentRid:   Resource.Rid;
        ownerRid:    Identity.User.Rid;
    }): Promise<Schedule> {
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



    // Live, and the principal may read it (RLS); null otherwise: trashed is a null here, not @Repository.Operation's 404.
    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, @AllowTrashed() rid: Schedule.Rid): Promise<Schedule | null> {
        const row = await this.selectJoined()
            .where('s.rid', '=', rid)
            .where(isLive('r.rid'))
            .executeTakeFirst();

        return row ? ForgeDB.Schedule.fromJoined(row) : null;
    }



    // The live schedules the principal can read; with a resource, those that build it or fire on it.
    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal, request: API.Schedule.List.Request): Promise<API.Schedule.List.Response> {

        const { query, sort, resourceRid, offset, limit } = request;

        let matches = this.selectJoined()
            .where(isLive('r.rid'));

        if (query)
            matches = matches.where('r.name', 'ilike', getContainsPattern(query));

        if (resourceRid)
            matches = matches.where(eb => eb.or([
                sql<boolean>`s.target -> 'resourceRids' ? ${resourceRid}`,
                sql<boolean>`s.trigger -> 'datasetRids' ? ${resourceRid}`,
            ]));

        const rows = await matches
            .orderBy(SORTS[sort.by], sort.direction)
            .orderBy('r.rid')
            .offset(offset)
            .limit(limit + 1)
            .execute();

        const { items, nextOffset } = Pagination.Offset.toPage(rows, request);

        return {
            schedules: items.map(ForgeDB.Schedule.fromJoined),
            nextOffset,
        };
    }



    // Its trigger, target and options replaced; its owner, pause and last firing kept.
    @Transactional()
    @Repository.Operation()
    public async replace(
        principal:  Principal,
        rid:        Schedule.Rid,
        definition: ScheduleDefinition,
    ): Promise<Schedule> {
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
    @Repository.Operation()
    public async setPaused(principal: Principal, rid: Schedule.Rid, paused: boolean): Promise<Schedule> {
        requireAffected(await this.trx
            .updateTable('forge.schedule')
            .set({ paused })
            .where('rid', '=', rid)
            .executeTakeFirst());

        return this.getChanged(rid);
    }



    // The firing's outcome, written as the service: whoever's build it started, the schedule records it.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async recordFiring(
        principal: Principal.Service,
        rid:       Schedule.Rid,
        firing:    Schedule.Firing,
    ): Promise<Schedule> {
        requireAffected(await this.trx
            .updateTable('forge.schedule')
            .set({ last_firing: json(firing) })
            .where('rid', '=', rid)
            .executeTakeFirst());

        return this.getChanged(rid);
    }



    // Every live time-triggered schedule that isn't paused: the timers Redis should hold.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async listTimeTriggered(principal: Principal.Service): Promise<Schedule[]> {
        const rows = await this.selectJoined()
            .where(sql<boolean>`s.trigger ->> 'type' = 'time'`)
            .where('s.paused', '=', false)
            .where(isLive('r.rid'))
            .execute();

        return rows.map(ForgeDB.Schedule.fromJoined);
    }



    // Every live schedule that isn't paused and fires on this event on this dataset.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async listTriggeredBy(
        principal:  Principal.Service,
        event:      Schedule.Trigger.Event,
        datasetRid: Dataset.Rid,
    ): Promise<Schedule[]> {
        const rows = await this.selectJoined()
            .where(sql<boolean>`s.trigger ->> 'event' = ${event}`)
            .where(sql<boolean>`s.trigger -> 'datasetRids' ? ${datasetRid}`)
            .where('s.paused', '=', false)
            .where(isLive('r.rid'))
            .execute();

        return rows.map(ForgeDB.Schedule.fromJoined);
    }



    // Its builds keep its RID: they point at its Library row, the tombstone. Gone already is fine: a purge may run twice.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async delete(principal: Principal.Service, @AllowTrashed() rid: Schedule.Rid): Promise<void> {
        await this.trx
            .deleteFrom('forge.schedule')
            .where('rid', '=', rid)
            .execute();
    }



    // Read back in the transaction that just changed it.
    private async getChanged(rid: Schedule.Rid): Promise<Schedule> {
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
