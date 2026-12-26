import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Dataset, Gatekeeper, Identity, Library } from '@quarry/shared/domain';
import { db, destroyPool } from '@quarry/platform-kernel/db/pool';

type Rid     = Library.Resource.Rid;
type UserRid = Identity.User.Rid;

const ACTIONS: Gatekeeper.Action.Name[] = ['discover', 'read', 'write', 'manage'];
const ROLES:   Gatekeeper.Role.Name[]   = ['discoverer', 'viewer', 'editor', 'owner'];

// `gatekeeper.can` answers for one resource, `gatekeeper.my_resources` for all of them at once: always the same.
describe('gatekeeper.my_resources', () => {

    const project  = Library.Project.createRid();
    const folder   = Library.Folder.createRid();
    const inside   = Library.Folder.createRid();
    const dataset  = Dataset.createRid();
    const sibling  = Dataset.createRid();
    const elsewhere = Library.Project.createRid();

    const resources: [Rid, Library.Resource.Type, Rid | null][] = [
        [project,   'project', null],
        [folder,    'folder',  project],
        [inside,    'folder',  folder],
        [dataset,   'dataset', inside],
        [sibling,   'dataset', project],
        [elsewhere, 'project', null],
    ];
    const all = resources.map(([rid]) => rid);

    let creator: UserRid;

    beforeAll(async () => {
        creator = await createUser('admin');

        for (const [rid, type, parentRid] of resources)
            await sql`
                insert into library.resource (rid, type, name, parent_rid, created_by)
                values (${rid}, ${type}, ${`Test ${randomUUID()}`}, ${parentRid}, ${creator})`.execute(db());
    });

    afterAll(destroyPool);



    async function createUser(workspaceRole: 'admin' | 'member' = 'member'): Promise<UserRid> {
        const userRid = Identity.User.fromAuthId(randomUUID());

        await sql`
            insert into identity."user" (rid, email, display_name, workspace_role)
            values (${userRid}, ${`${userRid}@test.quarry`}, 'Test user', ${workspaceRole})`.execute(db());

        return userRid;
    }

    async function grant(userRid: UserRid, rid: Rid, role: Gatekeeper.Role.Name): Promise<void> {
        await sql`
            insert into gatekeeper.role_grant (resource_rid, user_rid, role)
            values (${rid}, ${userRid}, ${role})`.execute(db());
    }

    // Themselves, as viewer, in their own transaction: what RLS allows them.
    async function grantAs(userRid: UserRid, rid: Rid): Promise<void> {
        await db().transaction().execute(async trx => {
            await sql`select set_config('role', 'quarry_user', true), set_config('app.user_rid', ${userRid}, true)`.execute(trx);
            await sql`
                insert into gatekeeper.role_grant (resource_rid, user_rid, role)
                values (${rid}, ${userRid}, 'viewer')`.execute(trx);
        });
    }

    async function grantThroughGroup(userRid: UserRid, rid: Rid, role: Gatekeeper.Role.Name): Promise<void> {
        const groupRid = Identity.Group.createRid();

        await sql`insert into identity."group" (rid, name) values (${groupRid}, ${groupRid})`.execute(db());
        await sql`insert into identity.group_member (group_rid, user_rid) values (${groupRid}, ${userRid})`.execute(db());
        await sql`
            insert into gatekeeper.role_grant (resource_rid, group_rid, role)
            values (${rid}, ${groupRid}, ${role})`.execute(db());
    }



    // What they may do, asked both ways as the user; and what they see of library.resource, which has the new rule.
    async function ask(userRid: UserRid | '', scope?: Gatekeeper.Scope) {
        return db().transaction().execute(async trx => {
            await sql`
                select set_config('role', 'quarry_user', true),
                       set_config('app.user_rid', ${userRid}, true),
                       set_config('app.scope', ${scope ? JSON.stringify(scope) : ''}, true)`.execute(trx);

            const { rows } = await sql<{ action: Gatekeeper.Action.Name; each: Rid[]; together: Rid[] }>`
                select action,
                       array(select rid from unnest(${all}::text[]) rid
                              where gatekeeper.can(rid, action) order by rid) as each,
                       array(select rid from unnest(${all}::text[]) rid
                              where rid in (select gatekeeper.my_resources(action)) order by rid) as together
                  from unnest(${ACTIONS}::text[]) action`.execute(trx);

            const seen = await sql<{ rid: Rid }>`
                select rid from library.resource where rid = any(${all}::text[]) order by rid`.execute(trx);

            const expected = await sql<{ rid: Rid }>`
                select rid from jsonb_to_recordset(${JSON.stringify(resources.map(([rid, , parent]) => ({ rid, parent })))}::jsonb)
                    as r(rid text, parent text)
                 where gatekeeper.can(rid, 'discover') or gatekeeper.can(parent, 'discover') order by rid`.execute(trx);

            for (const { action, each, together } of rows)
                expect(together, action).toEqual(each);

            expect(seen.rows).toEqual(expected.rows);

            const may = Object.fromEntries(rows.map(({ action, together }) => [action, new Set(together)]));

            return {
                may:  may as Record<Gatekeeper.Action.Name, Set<Rid>>,
                seen: new Set(seen.rows.map(({ rid }) => rid)),
            };
        });
    }



    it.each(ROLES)('a direct %s grant reaches everything under it, on every resource', async role => {
        for (const rid of all) {
            const userRid = await createUser();

            await grant(userRid, rid, role);
            await ask(userRid);
        }

        const userRid = await createUser();

        await grant(userRid, folder, role);

        const { may, seen } = await ask(userRid);
        const rank          = ROLES.indexOf(role);

        for (const [index, action] of ACTIONS.entries())
            expect(may[action]).toEqual(new Set(index <= rank ? [folder, inside, dataset] : []));

        expect(seen).toEqual(new Set([folder, inside, dataset]));
    });



    it('takes the highest of direct, inherited and group grants', async () => {
        const userRid = await createUser();

        await grant(userRid, project, 'viewer');
        await grant(userRid, dataset, 'discoverer');
        await grantThroughGroup(userRid, inside, 'editor');

        const { may } = await ask(userRid);

        expect(may.read).toEqual(new Set([project, folder, inside, dataset, sibling]));
        expect(may.write).toEqual(new Set([inside, dataset]));
        expect(may.manage.size).toBe(0);
    });



    it('gives an admin only what they are granted', async () => {
        const userRid = await createUser('admin');

        expect((await ask(userRid)).seen.size).toBe(0);

        await grant(userRid, folder, 'viewer');

        const { may, seen } = await ask(userRid);

        expect(may.read).toEqual(new Set([folder, inside, dataset]));
        expect(may.write.size).toBe(0);
        expect(seen).toEqual(new Set([folder, inside, dataset]));
    });



    it('makes a project its creator’s', async () => {
        const { may } = await ask(creator);

        expect(may.manage).toEqual(new Set(all));
    });



    it('lets an admin manage the grants on anything, and no one else', async () => {
        const admin  = await createUser('admin');
        const member = await createUser();

        await expect(grantAs(admin, elsewhere)).resolves.not.toThrow();
        expect((await ask(admin)).seen).toEqual(new Set([elsewhere]));

        await expect(grantAs(member, elsewhere)).rejects.toThrow('row-level security');
    });



    it('gives a deactivated member, a stranger and no one nothing', async () => {
        const deactivated = await createUser();

        await grant(deactivated, project, 'owner');
        await sql`update identity."user" set deactivated_at = now() where rid = ${deactivated}`.execute(db());

        for (const userRid of [deactivated, await createUser(), Identity.User.fromAuthId(randomUUID()), ''] as const) {
            const { may, seen } = await ask(userRid);

            expect(may.discover.size).toBe(0);
            expect(seen.size).toBe(0);
        }
    });



    it('keeps a scoped token to its scope and the user’s own access', async () => {
        const member = await createUser();
        const admin  = await createUser('admin');

        await grant(member, folder, 'viewer');

        const scope: Gatekeeper.Scope = {
            [dataset]: 'write',      // more than the member has
            [inside]:  'discover',
            [sibling]: 'read',       // the member has nothing there
        };

        const asMember = await ask(member, scope);

        expect(asMember.may.read).toEqual(new Set([dataset]));
        expect(asMember.may.write.size).toBe(0);
        expect(asMember.seen).toEqual(new Set([inside, dataset]));

        await grant(admin, project, 'owner');

        const asAdmin = await ask(admin, scope);

        expect(asAdmin.may.write).toEqual(new Set([dataset]));
        expect(asAdmin.may.read).toEqual(new Set([dataset, sibling]));
        expect((await ask(admin, {})).seen.size).toBe(0);
    });



    // A rule that calls gatekeeper.can starts a query for every row. These have to look up each row's resource first.
    it('is what every read rule asks, but the three whose rows don’t name their resource', async () => {
        const { rows } = await sql<{ table: string }>`
            select schemaname || '.' || tablename as "table" from pg_policies
             where cmd = 'SELECT' and qual like '%gatekeeper.can(%' order by 1`.execute(db());

        expect(rows.map(row => row.table)).toEqual([
            'catalog.transaction_change',
            'forge.recipe_input',
            'forge.recipe_output',
        ]);
    });



    it('follows a grant, a move and a revocation made earlier in the transaction', async () => {
        const userRid = await createUser();
        const moved   = Library.Folder.createRid();

        await db().transaction().execute(async trx => {

            const seesMoved = async () => {
                await sql`select set_config('role', 'quarry_user', true), set_config('app.user_rid', ${userRid}, true)`.execute(trx);

                const { rows } = await sql`select rid from library.resource where rid = ${moved}`.execute(trx);

                // The changes between are the server's own.
                await sql`select set_config('role', 'none', true), set_config('app.user_rid', '', true)`.execute(trx);

                return rows.length === 1;
            };

            await sql`
                insert into library.resource (rid, type, name, parent_rid, created_by)
                values (${moved}, 'folder', ${moved}, ${elsewhere}, ${userRid})`.execute(trx);
            await sql`
                insert into gatekeeper.role_grant (resource_rid, user_rid, role)
                values (${project}, ${userRid}, 'viewer')`.execute(trx);

            expect(await seesMoved()).toBe(false);

            await sql`update library.resource set parent_rid = ${inside} where rid = ${moved}`.execute(trx);

            expect(await seesMoved()).toBe(true);

            await sql`delete from gatekeeper.role_grant where user_rid = ${userRid}`.execute(trx);

            expect(await seesMoved()).toBe(false);
        });
    });
});
