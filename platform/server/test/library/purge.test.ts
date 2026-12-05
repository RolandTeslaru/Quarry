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

    // The owner's connection: a credential in the project, trashed unless asked not to be.
    async function createCredential(options: { trashed: boolean } = { trashed: true }): Promise<Keychain.Credential.Rid> {
        const rid = Keychain.Credential.createRid();

        await sql`
            insert into library.resource (rid, type, name, parent_rid, created_by)
            values (${rid}, 'credential', 'Prod DB', ${projectRid}, ${owner.userRid})`.execute(db());

        await sql`
            insert into keychain.credential (rid, template_id, blob)
            values (${rid}, 'postgres', '00000000:00:00:00')`.execute(db());

        if (options.trashed) {
            await sql`
                update library.resource set trashed_at = now(), trashed_by = ${owner.userRid}
                 where rid = ${rid}`.execute(db());
        }

        return rid;
    }

    async function getState(rid: Keychain.Credential.Rid) {
        const credentials = await sql`select rid from keychain.credential where rid = ${rid}`.execute(db());
        const resources = await sql<{ purged_at: Date | null }>`select purged_at from library.resource where rid = ${rid}`.execute(db());

        return {
            hasCredentialRow: credentials.rows.length === 1,
            purgedAt:         resources.rows[0].purged_at,
        };
    }



    it("runs the type's handler and leaves the Library row as a tombstone, out of the trash for good", async () => {
        const rid = await createCredential();

        await trash.purgeMany(owner, [rid]);

        const state = await getState(rid);

        expect(state.hasCredentialRow).toBe(false);
        expect(state.purgedAt).toBeInstanceOf(Date);

        const listed = await trash.list(owner);

        expect(listed.map((resource) => resource.rid)).not.toContain(rid);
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

        const listed = await trash.list(owner);

        expect(listed.map((resource) => resource.rid)).not.toContain(rid);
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

    it('refuses projects, folders, and types without a handler yet', async () => {
        await expect(trash.purgeMany(owner, [projectRid])).rejects.toBeInstanceOf(NotImplementedException);
        await expect(trash.purgeMany(owner, [Library.Folder.createRid()])).rejects.toBeInstanceOf(NotImplementedException);
        await expect(trash.purgeMany(owner, [Dataset.createRid()])).rejects.toBeInstanceOf(NotImplementedException);
    });
});
