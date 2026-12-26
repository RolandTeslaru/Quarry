import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { z } from 'zod';
import { Audit, Foundations, Identity, type Library, Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { getContainsPattern } from '@quarry/platform-kernel/db/like';
import { Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { json, type Table } from '@quarry/platform-kernel/db/table';
import { LibraryDB } from '@quarry/platform-kernel/services/Library/library.db';
import { DurableQueueHandle, InjectDurableQueue } from '@quarry/platform-kernel/infra/durable';

import Pagination = Foundations.Pagination;

const RECENT_SORTS = {
    openedAt: sql`latest.at`,
    name:     sql`lower(r.name)`,
};

/**
 * The `audit` schema: access events, append-only. Reads, opens and refusals arrive through the outbox
 * (audit.record) and are stored by the main server; writes of other services' rows are recorded by
 * triggers (audit/001_initial.sql).
 */
export namespace AuditDB {

    export namespace AccessEvent {
        export const Row = z.object({
            id:             z.coerce.number().int(),          // bigint — node-postgres returns it as text
            at:             z.date(),
            user_rid:       z.string(),
            via:            z.string().nullable(),
            resource_rid:   z.string(),
            resource_type:  z.string(),
            resource_name:  z.string().nullable(),
            action:         Audit.AccessEvent.Action,
            application_id: Platform.Application.Id.nullable(),
            detail:         z.record(z.string(), z.unknown()),
            event_id:       z.string().nullable(),            // the audit.record message's job id; null for the triggers' rows
        });
        export type Row = z.infer<typeof Row>;

        export const toDomain = (row: Row): Audit.AccessEvent => Audit.AccessEvent.Schema.parse({
            id:            row.id,
            at:            row.at,
            userRid:       row.user_rid,
            via:           row.via,
            resourceRid:   row.resource_rid,
            resourceType:  row.resource_type,
            resourceName:  row.resource_name,
            action:        row.action,
            applicationId: row.application_id,
            detail:        row.detail,
        });
    }

    export interface Tables extends LibraryDB.ReadTables {
        'audit.access_event': Table<typeof AccessEvent.Row, 'id' | 'at' | 'via' | 'resource_name' | 'application_id' | 'detail' | 'event_id'>;
    }
}

/** One event to record: the resource, by RID and its type segment; the actor comes from the principal. */
export interface NewEvent {
    resourceRid:    Foundations.Rid;
    action:         Exclude<Audit.AccessEvent.Action, 'open' | 'modify'>;     // open has its own method; modify is the triggers'
    detail?:        Record<string, unknown>;
}

@Injectable()
export class AuditRepository extends Repository<AuditDB.Tables> {

    constructor(
        @InjectDurableQueue(Audit.DurableQueue.Record)
        private readonly recordQueue: DurableQueueHandle<typeof Audit.Queue.Record.Definition>,
    ) {
        super();
    }



    // A denied resource may be trashed, so its RID stays in the event payload.
    @Transactional()
    @Repository.Operation({ accepts: ['user', 'delegate'] })
    public async record(principal: Principal.User | Principal.Delegate, event: NewEvent): Promise<void> {
        await this.recordQueue.add([{
            jobId:   randomUUID(),
            message: {
                at:            new Date(),
                userRid:       principal.userRid,
                via:           principal.type === 'delegate' ? principal.via : null,
                resourceRid:   event.resourceRid,
                resourceType:  Foundations.Rid.unpack(event.resourceRid).type,
                action:        event.action,
                applicationId: null,
                detail:        event.detail ?? {},
            },
        }]);
    }



    @Transactional()
    @Repository.Operation({ accepts: ['user'] })
    public async recordOpen(principal: Principal.User, opened: {
        rid:         Library.Resource.Rid;
        type:        Library.Resource.Type;
        application: Platform.Application.Id;
    }): Promise<void> {
        await this.recordQueue.add([{
            jobId:   randomUUID(),
            message: {
                at:            new Date(),
                userRid:       principal.userRid,
                via:           null,
                resourceRid:   opened.rid,
                resourceType:  opened.type,
                action:        'open',
                applicationId: opened.application,
                detail:        {},
            },
        }]);
    }



    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async store(principal: Principal.Service, jobId: string, record: Audit.Queue.Record.Job): Promise<void> {
        await this.trx
            .insertInto('audit.access_event')
            .values({
                at:             record.at,
                user_rid:       record.userRid,
                via:            record.via,
                resource_rid:   record.resourceRid,
                resource_type:  record.resourceType,
                resource_name:  sql<string | null>`(select name from library.resource where rid = ${record.resourceRid})`,
                action:         record.action,
                application_id: record.applicationId,
                detail:         json(record.detail),
                event_id:       jobId,
            })
            .onConflict((conflict) => conflict.column('event_id').doNothing())
            .execute();

        await this.recordQueue.ack([jobId]);
    }



    @Transactional()
    @Repository.Operation({ accepts: ['user'] })
    public async recents(
        principal: Principal.User,
        request:   Audit.API.AccessEvent.Recents.Request,
    ): Promise<Audit.API.AccessEvent.Recents.Response> {

        const { application, query, sort, offset, limit } = request;

        const latest = this.trx
            .selectFrom('audit.access_event')
            .distinctOn('resource_rid')
            .select(['resource_rid', 'at'])
            .where('user_rid', '=', principal.userRid)
            .where('application_id', '=', application)
            .where('action', '=', 'open')
            .orderBy('resource_rid')
            .orderBy('at', 'desc')
            .as('latest');

        let matches = this.trx
            .selectFrom(latest)
            .innerJoin('library.resource as r', 'r.rid', 'latest.resource_rid')
            .leftJoin('library.resource as parent', 'parent.rid', 'r.parent_rid')
            .selectAll('r')
            .select(['latest.at as opened_at', 'parent.name as parent_name'])
            .where(isLive('r.rid'));

        if (query)
            matches = matches.where('r.name', 'ilike', getContainsPattern(query));

        const rows = await matches
            .orderBy(RECENT_SORTS[sort.by], sort.direction)
            .orderBy('r.rid')
            .offset(offset)
            .limit(limit + 1)
            .execute();

        const { items, nextOffset } = Pagination.Offset.toPage(rows, request);

        const recents = items.map(row => Audit.AccessEvent.Recent.parse({
            resource:   LibraryDB.Resource.toBase(LibraryDB.Resource.Row.parse(row)),
            parentName: row.parent_name,
            openedAt:   row.opened_at,
        }));

        return {
            recents,
            nextOffset,
        };
    }



    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async list(_principal: Principal.Service, filter: {
        resourceRid?: string;
        userRid?:     Identity.User.Rid | string;
        action?:      Audit.AccessEvent.Action;
        from?:        Date;
        to?:          Date;
        before?:      number;
        limit:        number;
    }): Promise<Audit.AccessEvent[]> {

        let query = this.trx.selectFrom('audit.access_event').selectAll();

        if (filter.resourceRid)
            query = query.where('resource_rid', '=', filter.resourceRid);

        if (filter.userRid)
            query = query.where('user_rid', '=', filter.userRid);

        if (filter.action)
            query = query.where('action', '=', filter.action);

        if (filter.from)
            query = query.where('at', '>=', filter.from);

        if (filter.to)
            query = query.where('at', '<', filter.to);

        if (filter.before)
            query = query.where('id', '<', filter.before);

        const rows = await query.orderBy('id', 'desc').limit(filter.limit).execute();

        return rows.map((row) => AuditDB.AccessEvent.toDomain(AuditDB.AccessEvent.Row.parse(row)));
    }
}
