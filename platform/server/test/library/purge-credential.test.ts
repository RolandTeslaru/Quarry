import { randomUUID } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Identity, Keychain, Library } from '@quarry/shared/domain';
import { db, destroyPool } from '@quarry/platform-kernel/db/pool';
import { KernelModule } from '@quarry/platform-kernel/kernel.module';
import { TrashService } from '@quarry/platform-kernel/services/Library/services/trash/trash.service';

@Module({ imports: [KernelModule] })
class KernelTestModule {}

/** A trashed credential purged through its handler: its row and values go, its Library row stays, the tombstone. */
describe('purging a credential', () => {

    let app: INestApplicationContext;
    let trash: TrashService;

    beforeAll(async () => {
        app = await NestFactory.createApplicationContext(KernelTestModule, { logger: false });
        trash = app.get(TrashService);
    });

    afterAll(async () => {
        await app.close();
        await destroyPool();
    });

    // The owner's connection: a trashed credential in a project, written directly.
    const createTrashedCredential = async () => {
        const userRid = Identity.User.fromAuthId(randomUUID());
        const projectRid = Library.Project.createRid();
        const rid = Keychain.Credential.createRid();

        await sql`
            insert into identity."user" (rid, email, display_name, workspace_role)
            values (${userRid}, ${`${userRid}@test.quarry`}, 'Test user', 'admin')`.execute(db());

        await sql`
            insert into library.resource (rid, type, name, created_by)
            values (${projectRid}, 'project', ${`Test ${randomUUID()}`}, ${userRid})`.execute(db());

        await sql`
            insert into library.resource (rid, type, name, parent_rid, created_by)
            values (${rid}, 'credential', 'Prod DB', ${projectRid}, ${userRid})`.execute(db());

        await sql`
            insert into keychain.credential (rid, template_id, blob)
            values (${rid}, 'postgres', '00000000:00:00:00')`.execute(db());

        await sql`
            update library.resource set trashed_at = now(), trashed_by = ${userRid}
             where rid = ${rid}`.execute(db());

        return rid;
    };

    const getRows = async (rid: Keychain.Credential.Rid) => {
        const credentials = await sql`select rid from keychain.credential where rid = ${rid}`.execute(db());
        const resources = await sql<{ name: string }>`select name from library.resource where rid = ${rid}`.execute(db());

        return {
            credentials: credentials.rows.length,
            resources:   resources.rows,
        };
    };

    it('deletes its row and keeps the Library row', async () => {
        const rid = await createTrashedCredential();

        await trash.runPurgeHandler(rid);

        expect(await getRows(rid)).toEqual({
            credentials: 0,
            resources:   [{ name: 'Prod DB' }],
        });
    });

    it('is safe to run twice', async () => {
        const rid = await createTrashedCredential();

        await trash.runPurgeHandler(rid);
        await trash.runPurgeHandler(rid);

        expect((await getRows(rid)).credentials).toBe(0);
    });
});
