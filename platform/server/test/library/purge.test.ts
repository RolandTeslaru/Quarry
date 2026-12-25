import { randomUUID } from 'node:crypto';
import { ConflictException, ForbiddenException, Module, NotFoundException, NotImplementedException, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Dataset, type Gatekeeper, Identity, Keychain, Library } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { db, destroyPool } from '@quarry/platform-kernel/db/pool';
import { KernelModule } from '@quarry/platform-kernel/kernel.module';
import { TrashService } from '@quarry/platform-kernel/services/Library/services/trash/trash.service';

@Module({ imports: [KernelModule] })
class KernelTestModule {}

/** Purging from the trash, one resource at a time: by its owner, only what's trashed, only types with a handler. */
describe('purge', () => {

    let app: INestApplicationContext;
    let trash: TrashService;
    let owner: Principal.User;
    let editor: Principal.User;
    let projectRid: Library.Project.Rid;

    beforeAll(async () => {
        app = await NestFactory.createApplicationContext(KernelTestModule, { logger: false });
        trash = app.get(TrashService);

        owner = await createUser();
        editor = await createUser();
        projectRid = Library.Project.createRid();

        await sql`
            insert into library.resource (rid, type, name, created_by)
            values (${projectRid}, 'project', ${`Test ${randomUUID()}`}, ${owner.userRid})`.execute(db());

        await grant(owner, 'owner');
        await grant(editor, 'editor');
    });

    afterAll(async () => {
        await app.close();
        await destroyPool();
    });



    // Members, not admins: their rank is their grants on the project.
    async function createUser(): Promise<Principal.User> {
        const userRid = Identity.User.fromAuthId(randomUUID());

        await sql`
            insert into identity."user" (rid, email, display_name, workspace_role)
            values (${userRid}, ${`${userRid}@test.quarry`}, 'Test user', 'member')`.execute(db());

        return { type: 'user', userRid, workspaceRole: 'member' };
    }

    async function grant(member: Principal.User, role: Gatekeeper.Role.Name): Promise<void> {
        await sql`
            insert into gatekeeper.role_grant (resource_rid, user_rid, role)
            values (${projectRid}, ${member.userRid}, ${role})`.execute(db());
    }

    // The owner's connection: a credential in the project (or a folder), trashed unless asked not to be.
    async function createCredential(
        options: { trashed?: boolean; parentRid?: Library.Resource.Rid } = {},
    ): Promise<Keychain.Credential.Rid> {
        const { trashed = true, parentRid = projectRid } = options;
        const rid = Keychain.Credential.createRid();

        await sql`
            insert into library.resource (rid, type, name, parent_rid, created_by)
            values (${rid}, 'credential', ${`Prod DB ${randomUUID()}`}, ${parentRid}, ${owner.userRid})`.execute(db());

        await sql`
            insert into keychain.credential (rid, template_id, blob)
            values (${rid}, 'postgres', '00000000:00:00:00')`.execute(db());

        if (trashed) {
            await sql`
                update library.resource set trashed_at = now(), trashed_by = ${owner.userRid}
                 where rid = ${rid}`.execute(db());
        }

        return rid;
    }

    // The owner's connection: a folder under `parentRid`.
    async function createFolder(parentRid: Library.Resource.Rid = projectRid): Promise<Library.Folder.Rid> {
        const rid = Library.Folder.createRid();

        await sql`
            insert into library.resource (rid, type, name, parent_rid, created_by)
            values (${rid}, 'folder', ${`Folder ${randomUUID()}`}, ${parentRid}, ${owner.userRid})`.execute(db());

        return rid;
    }

    async function trashResource(rid: Library.Resource.Rid): Promise<void> {
        await sql`update library.resource set trashed_at = now(), trashed_by = ${owner.userRid} where rid = ${rid}`.execute(db());
    }

    async function getTombstone(rid: Library.Resource.Rid) {
        const { rows } = await sql<{ trashed_at: Date | null; purge_started_at: Date | null; purged_at: Date | null }>`
            select trashed_at, purge_started_at, purged_at from library.resource where rid = ${rid}`.execute(db());

        return rows[0];
    }

    async function getState(rid: Keychain.Credential.Rid) {
        const credentials = await sql`select rid from keychain.credential where rid = ${rid}`.execute(db());
        const resources = await sql<{ purged_at: Date | null }>`select purged_at from library.resource where rid = ${rid}`.execute(db());

        return {
            hasCredentialRow: credentials.rows.length === 1,
            purgedAt:         resources.rows[0].purged_at,
        };
    }



    // Every page: on one page alone, something further on would read as gone.
    async function getTrashRids(): Promise<Library.Resource.Rid[]> {
        const rids: Library.Resource.Rid[] = [];

        let offset: number | null = 0;

        while (offset !== null) {
            const request: Library.API.Resource.ListTrash.Request = { offset, limit: 100 };
            const page: Library.API.Resource.ListTrash.Response = await trash.list(owner, request);

            rids.push(...page.resources.map(resource => resource.rid));
            offset = page.nextOffset;
        }

        return rids;
    }



    it("runs the type's handler and leaves the Library row as a tombstone, out of the trash for good", async () => {
        const rid = await createCredential();

        await trash.purgeMany(owner, [rid]);

        const state = await getState(rid);

        expect(state.hasCredentialRow).toBe(false);
        expect(state.purgedAt).toBeInstanceOf(Date);

        expect(await getTrashRids()).not.toContain(rid);
        await expect(trash.restore(owner, [rid])).rejects.toBeInstanceOf(NotFoundException);
    });

    it('can run again, keeping the first purge time', async () => {
        const rid = await createCredential();

        await trash.purgeMany(owner, [rid]);
        const first = (await getState(rid)).purgedAt;

        await trash.purgeMany(owner, [rid]);

        expect((await getState(rid)).purgedAt).toEqual(first);
    });

    it('leaves the trash and can no longer be restored once started; a crash before the end is finished by running it again', async () => {
        const rid = await createCredential();

        // Where a crash between the handler and the end would leave it: started, content still there, not purged.
        await sql`update library.resource set purge_started_at = now() where rid = ${rid}`.execute(db());

        expect(await getTrashRids()).not.toContain(rid);
        await expect(trash.restore(owner, [rid])).rejects.toBeInstanceOf(NotFoundException);

        await trash.purgeMany(owner, [rid]);

        const state = await getState(rid);

        expect(state.hasCredentialRow).toBe(false);
        expect(state.purgedAt).toBeInstanceOf(Date);
    });

    it("is the owner's: an editor is refused, and nothing changes", async () => {
        const rid = await createCredential();

        await expect(trash.purgeMany(editor, [rid])).rejects.toBeInstanceOf(ForbiddenException);

        expect(await getState(rid)).toEqual({
            hasCredentialRow: true,
            purgedAt:         null,
        });
    });

    it('refuses what is not in the trash', async () => {
        const rid = await createCredential({ trashed: false });

        await expect(trash.purgeMany(owner, [rid])).rejects.toBeInstanceOf(ConflictException);

        expect((await getState(rid)).hasCredentialRow).toBe(true);
    });

    it('refuses a type without a handler yet', async () => {
        await expect(trash.purgeMany(owner, [Dataset.createRid()])).rejects.toBeInstanceOf(NotImplementedException);
    });

    describe('a folder', () => {

        it("purges everything under it, its folders' contents too, and leaves each a tombstone trashed with it", async () => {
            const folder = await createFolder();
            const inner = await createFolder(folder);
            const top = await createCredential({ trashed: false, parentRid: folder });
            const deep = await createCredential({ trashed: false, parentRid: inner });

            await trashResource(folder);
            await trash.purgeMany(owner, [folder]);

            const trashedAt = (await getTombstone(folder)).trashed_at;

            for (const rid of [top, deep])
                expect(await getState(rid)).toEqual({ hasCredentialRow: false, purgedAt: expect.any(Date) });

            for (const rid of [folder, inner, top, deep]) {
                expect(await getTombstone(rid)).toEqual({
                    trashed_at:       trashedAt,
                    purge_started_at: expect.any(Date),
                    purged_at:        expect.any(Date),
                });
            }

            expect(await getTrashRids()).not.toContain(folder);
        });

        it('keeps the time something under it was trashed itself, before the folder was', async () => {
            const folder = await createFolder();
            const earlier = await createCredential({ parentRid: folder });
            const before = (await getTombstone(earlier)).trashed_at;

            await trashResource(folder);
            await trash.purgeMany(owner, [folder]);

            expect((await getTombstone(earlier)).trashed_at).toEqual(before);
        });

        it('refuses it, before changing anything, when something under it has a type with no handler yet', async () => {
            const folder = await createFolder();
            const credential = await createCredential({ trashed: false, parentRid: folder });
            const dataset = Dataset.createRid();

            await sql`
                insert into library.resource (rid, type, name, parent_rid, created_by)
                values (${dataset}, 'dataset', 'Orders', ${folder}, ${owner.userRid})`.execute(db());

            await trashResource(folder);

            await expect(trash.purgeMany(owner, [folder])).rejects.toBeInstanceOf(NotImplementedException);

            expect(await getState(credential)).toEqual({ hasCredentialRow: true, purgedAt: null });
            expect(await getTombstone(folder)).toMatchObject({ purge_started_at: null });
            expect(await getTombstone(credential)).toMatchObject({ trashed_at: null, purge_started_at: null });
        });
    });

    describe('the daily sweep', () => {

        // The owner's connection: trashed `days` ago.
        async function backdate(rid: Library.Resource.Rid, days: number): Promise<void> {
            await sql`
                update library.resource set trashed_at = now() - make_interval(days => ${days})
                 where rid = ${rid}`.execute(db());
        }

        it('purges what was trashed more than 30 days ago, and leaves what was trashed since', async () => {
            const due = await createCredential();
            const kept = await createCredential();

            await backdate(due, 31);
            await backdate(kept, 29);

            await trash.sweepTrash();

            expect(await getState(due)).toEqual({ hasCredentialRow: false, purgedAt: expect.any(Date) });
            expect(await getState(kept)).toEqual({ hasCredentialRow: true, purgedAt: null });
        });

        it('purges a folder with what is under it', async () => {
            const folder = await createFolder();
            const inside = await createCredential({ trashed: false, parentRid: folder });

            await trashResource(folder);
            await backdate(folder, 31);

            await trash.sweepTrash();

            expect(await getState(inside)).toEqual({ hasCredentialRow: false, purgedAt: expect.any(Date) });
            expect(await getTombstone(folder)).toMatchObject({ purged_at: expect.any(Date) });
        });

        it('finishes a purge that started over an hour ago and never ended, however recently it was trashed', async () => {
            const stuck = await createCredential();

            await sql`update library.resource set purge_started_at = now() - interval '2 hours' where rid = ${stuck}`.execute(db());

            await trash.sweepTrash();

            expect(await getState(stuck)).toEqual({ hasCredentialRow: false, purgedAt: expect.any(Date) });
        });

        it('leaves in the trash what it cannot purge yet, and purges the rest', async () => {
            const folder = await createFolder();
            const dataset = Dataset.createRid();
            const due = await createCredential();

            await sql`
                insert into library.resource (rid, type, name, parent_rid, created_by)
                values (${dataset}, 'dataset', 'Orders', ${folder}, ${owner.userRid})`.execute(db());

            await trashResource(folder);
            await backdate(folder, 31);
            await backdate(due, 31);

            const result = await trash.sweepTrash();

            expect(result.failed).toBeGreaterThanOrEqual(1);
            expect(await getTombstone(folder)).toMatchObject({ purge_started_at: null, purged_at: null });
            expect(await getState(due)).toEqual({ hasCredentialRow: false, purgedAt: expect.any(Date) });
        });
    });

    describe('the weekly graveyard sweep', () => {

        async function countResources(rid: Library.Resource.Rid): Promise<number> {
            const { rows } = await sql<{ count: string }>`select count(*) from library.resource where rid = ${rid}`.execute(db());

            return Number(rows[0].count);
        }

        it('deletes a tombstone nothing refers to, its grants with it', async () => {
            const rid = await createCredential();

            await trash.purgeMany(owner, [rid]);
            await sql`
                insert into gatekeeper.role_grant (resource_rid, user_rid, role)
                values (${rid}, ${editor.userRid}, 'viewer')`.execute(db());

            await trash.sweepGraveyard();

            expect(await countResources(rid)).toBe(0);

            const { rows } = await sql`select 1 from gatekeeper.role_grant where resource_rid = ${rid}`.execute(db());

            expect(rows).toEqual([]);
        });

        it('deletes a purged folder in the same run as what was in it, deepest first', async () => {
            const folder = await createFolder();
            const inner = await createFolder(folder);
            const inside = await createCredential({ trashed: false, parentRid: inner });

            await trashResource(folder);
            await trash.purgeMany(owner, [folder]);

            await trash.sweepGraveyard();

            for (const rid of [folder, inner, inside])
                expect(await countResources(rid)).toBe(0);
        });

        it('keeps a tombstone something still refers to', async () => {
            const folder = await createFolder();
            const live = await createCredential({ trashed: false, parentRid: folder });

            // A purged folder with something live under it: what a RESTRICT keeps, made by hand.
            await sql`
                update library.resource set trashed_at = now(), purge_started_at = now(), purged_at = now()
                 where rid = ${folder}`.execute(db());

            const result = await trash.sweepGraveyard();

            expect(result.kept).toBeGreaterThanOrEqual(1);
            expect(await countResources(folder)).toBe(1);
            expect(await countResources(live)).toBe(1);
        });
    });
});
