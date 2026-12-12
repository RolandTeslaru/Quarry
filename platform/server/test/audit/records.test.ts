import { randomUUID } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Audit, Identity, Library } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { MainServerModule } from '@/main-server.module';
import { db, destroyPool } from '@quarry/platform-kernel/db/pool';
import { DurableQueues } from '@quarry/platform-kernel/infra/durable';
import { RELAY } from '@quarry/platform-kernel/infra/durable/queue/durable-queues';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { AuditService } from '@quarry/platform-kernel/services/Audit/audit.service';

/**
 * Audit records go through the outbox (docs/design/architecture-split.md §7): queued in the
 * transaction of the access, stored once by the main server, acked in the same transaction.
 */
describe('audit records', () => {

    let app: INestApplicationContext;
    let audit: AuditService;
    let repository: AuditRepository;
    let user: Principal.User;

    beforeAll(async () => {
        app = await NestFactory.createApplicationContext(MainServerModule, { logger: false });
        audit = app.get(AuditService);
        repository = app.get(AuditRepository);

        // These tests deliver records by hand so the worker cannot ack them before inspection.
        vi.spyOn(app.get(DurableQueues), 'relay').mockResolvedValue(0);

        const userRid = Identity.User.fromAuthId(randomUUID());

        await sql`insert into identity."user" (rid, email, display_name, workspace_role) values (${userRid}, ${`${userRid}@test.quarry`}, 'Test user', 'member')`.execute(db());
        user = { type: 'user', userRid, workspaceRole: 'member' };
    });

    afterAll(async () => {
        vi.restoreAllMocks();
        await app.close();
        await destroyPool();
    });

    const queued = async (resourceRid: string) => {
        const { rows } = await sql<{ job_id: string; payload: Audit.Queue.Record.Job }>`
            select job_id, payload from durable.outbox
             where queue_name = ${Audit.Queue.Record.Definition.name} and payload->>'resourceRid' = ${resourceRid}`.execute(db());

        return rows;
    };

    const stored = async (resourceRid: string) => {
        const { rows } = await sql<{ action: string; user_rid: string; detail: unknown }>`
            select action, user_rid, detail from audit.access_event where resource_rid = ${resourceRid}`.execute(db());

        return rows;
    };

    const storedNames = async (resourceRid: string) => {
        const { rows } = await sql<{ action: string; resource_name: string | null }>`
            select action, resource_name from audit.access_event where resource_rid = ${resourceRid} order by id`.execute(db());

        return rows;
    };

    // The owner's connection: no actor, so the triggers record nothing.
    const createProject = async (name: string) => {
        const rid = Library.Project.createRid();

        await sql`insert into library.resource (rid, type, name, created_by) values (${rid}, 'project', ${name}, ${user.userRid})`.execute(db());

        return rid;
    };

    // As the user, so the trigger records the rename.
    const renameAsUser = async (rid: string, name: string) => {
        await db().transaction().execute(async (trx) => {
            await sql`select set_config('app.user_rid', ${user.userRid}, true)`.execute(trx);
            await sql`update library.resource set name = ${name} where rid = ${rid}`.execute(trx);
        });
    };

    it("queues a read in the outbox, not the table — for the user, with what was read", async () => {
        const rid = Library.Project.createRid();

        await audit.record(user, { resourceRid: rid, action: 'read', detail: { op: 'preview' } });

        const [message] = await queued(rid);

        expect(app.get(DurableQueues).relay).toHaveBeenCalledWith(RELAY, Audit.DurableQueue.Record);
        expect(message.payload).toMatchObject({ userRid: user.userRid, via: null, resourceType: 'project', action: 'read', detail: { op: 'preview' } });
        expect(await stored(rid)).toEqual([]);
    });

    it('stores a record once however often it is delivered, and acks it', async () => {
        const rid = Library.Project.createRid();

        await audit.record(user, { resourceRid: rid, action: 'reveal' });

        const [message] = await queued(rid);
        const record = Audit.Queue.Record.Job.parse(message.payload);

        await repository.store(Principal.SELF('test'), message.job_id, record);
        await repository.store(Principal.SELF('test'), message.job_id, record);

        expect(await stored(rid)).toEqual([{ action: 'reveal', user_rid: user.userRid, detail: {} }]);
        expect(await queued(rid)).toEqual([]);
    });

    it("keeps the resource's name as it was when the access was recorded", async () => {
        const rid = await createProject('Orders');

        await audit.record(user, { resourceRid: rid, action: 'read' });

        const [message] = await queued(rid);

        await repository.store(Principal.SELF('test'), message.job_id, Audit.Queue.Record.Job.parse(message.payload));
        await renameAsUser(rid, 'Q4 orders');

        expect(await storedNames(rid)).toEqual([
            { action: 'read', resource_name: 'Orders' },
            { action: 'modify', resource_name: 'Q4 orders' },
        ]);
    });

    it('has no name for a resource that never existed', async () => {
        const rid = Library.Project.createRid();

        await audit.record(user, { resourceRid: rid, action: 'denied' });

        const [message] = await queued(rid);

        await repository.store(Principal.SELF('test'), message.job_id, Audit.Queue.Record.Job.parse(message.payload));

        expect(await storedNames(rid)).toEqual([{ action: 'denied', resource_name: null }]);
    });

    it('records nothing for the system acting on its own', async () => {
        const rid = Library.Project.createRid();

        await audit.record(Principal.SELF('test'), { resourceRid: rid, action: 'read' });

        expect(await queued(rid)).toEqual([]);
    });
});
