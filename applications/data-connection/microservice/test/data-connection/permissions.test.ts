import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DataConnection, Library } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { DataConnectionHarness } from '../support/data-connection-fixtures';

const FIRST_PAGE  = Library.API.Resource.ListChildren.Request.parse({});
const ALL_SOURCES = DataConnection.API.Source.List.Request.parse({ limit: 100 });

/**
 * Who may do what with sources and syncs — row-level security and
 * Gatekeeper, as members who aren't admins. An admin sets up a project with a
 * source (and its credential) and a sync; members get a role on the project
 * (inherited by everything in it), or none.
 *
 *   discoverer (1) see the source and its syncs
 *   viewer     (2) also read it: test, explore, preview
 *   editor     (3) also create sources and syncs
 *   no grant       see nothing: 404, never 403 — and the same 404 as a source that doesn't exist
 *
 * Probes (test, explore, preview) are gated before anything opens the source,
 * so the refusals need no source; their successes are in test/e2e.
 */
describe('source and sync permissions', () => {

    let harness: DataConnectionHarness;
    let admin: Principal.User;
    let editor: Principal.User;
    let viewer: Principal.User;
    let discoverer: Principal.User;
    let outsider: Principal.User;

    let projectRid: Library.Resource.Rid;
    let source: DataConnection.Source;
    let sync: DataConnection.Sync;
    let credentialRid: DataConnection.Source['credentialRid'];

    beforeAll(async () => {
        harness = await DataConnectionHarness.start();
        admin = await harness.createUser('admin');
        editor = await harness.createUser('member');
        viewer = await harness.createUser('member');
        discoverer = await harness.createUser('member');
        outsider = await harness.createUser('member');

        ({ projectRid, source } = await harness.createSource(admin));
        credentialRid = source.credentialRid;
        sync = await harness.createSync(admin, source);

        await harness.grant(admin, projectRid, editor, 'editor');
        await harness.grant(admin, projectRid, viewer, 'viewer');
        await harness.grant(admin, projectRid, discoverer, 'discoverer');
    });

    afterAll(async () => {
        await harness.stop();
    });

    const members = () => ({ admin, editor, viewer, discoverer });

    /** What a source that doesn't exist gets — what someone without a grant must get too. */
    async function notFoundMessage(fn: () => Promise<unknown>): Promise<string> {
        const error = await fn().then(() => null, (thrown: unknown) => thrown);

        expect(error).toBeInstanceOf(NotFoundException);

        return (error as NotFoundException).message;
    }

    describe('seeing a source (discover)', () => {

        it.each(['admin', 'editor', 'viewer', 'discoverer'] as const)('%s gets it, opens it and finds it in the list', async (who) => {
            const member = members()[who];

            await expect(harness.sources.get(member, source.rid)).resolves.toMatchObject({ rid: source.rid });
            await expect(harness.sources.open(member, source.rid, 'data-connection')).resolves.toMatchObject({ rid: source.rid });
            expect((await harness.sources.list(member, ALL_SOURCES)).sources.map((found) => found.rid)).toContain(source.rid);
        });

        it("someone without a grant doesn't: the same 404 as a source that doesn't exist, and absent from the list", async () => {
            const missing = DataConnection.Source.createRid();

            expect(await notFoundMessage(() => harness.sources.get(outsider, source.rid)))
                .toBe(await notFoundMessage(() => harness.sources.get(outsider, missing)));
            await expect(harness.sources.open(outsider, source.rid, 'data-connection')).rejects.toBeInstanceOf(NotFoundException);
            expect((await harness.sources.list(outsider, ALL_SOURCES)).sources.map((found) => found.rid)).not.toContain(source.rid);
        });

        it("records no audit open for someone who can't see it", async () => {
            await expect(harness.sources.open(outsider, source.rid, 'data-connection')).rejects.toThrow();

            const opens = (await harness.auditEvents(source.rid)).filter((event) => event.action === 'open');

            expect(opens.map((event) => event.user_rid)).not.toContain(outsider.userRid);
        });
    });

    describe('creating a source (write on the folder, read on the credential)', () => {

        const request = () => ({
            parentRid: projectRid, description: null, definitionId: 'postgres', config: {}, credentialRid, outputFolderRid: null,
        });

        it('an editor may', async () => {
            await expect(harness.sources.create(editor, { ...request(), name: 'By editor' })).resolves.toMatchObject({ parentRid: projectRid });
        });

        it('rolls back the source, Library resource and grants together if granting fails', async () => {

            const grant = harness.gatekeeper.grantMany.bind(harness.gatekeeper);
            const error = new Error('grant failed');

            const grants = vi.spyOn(harness.gatekeeper, 'grantMany').mockImplementationOnce(async (principal, entries) => {
                await grant(principal, entries);
                throw error;
            });

            try {
                await expect(harness.sources.create(editor, {
                    ...request(),
                    name: 'Rolled back',
                })).rejects.toBe(error);

                const sourceRid = grants.mock.calls[0][1][0].resourceRid;

                expect(await harness.countRows('data_connection.source', 'rid', sourceRid)).toBe(0);
                expect(await harness.countRows('library.resource', 'rid', sourceRid)).toBe(0);
                expect(await harness.countRows('gatekeeper.role_grant', 'resource_rid', sourceRid)).toBe(0);
            }
            finally {
                grants.mockRestore();
            }
        });



        it('keeps the denial audit when the source transaction rolls back', async () => {

            await expect(harness.sources.create(viewer, {
                ...request(),
                name: 'Denied',
            })).rejects.toBeInstanceOf(ForbiddenException);

            expect(await harness.auditEvents(projectRid)).toContainEqual(expect.objectContaining({
                user_rid: viewer.userRid,
                action:   'denied',
                detail:   { action: 'write' },
            }));
        });



        it.each(['viewer', 'discoverer'] as const)('a %s may not: 403', async (who) => {
            await expect(harness.sources.create(members()[who], { ...request(), name: `By ${who}` }))
                .rejects.toBeInstanceOf(ForbiddenException);
        });

        it('someone without a grant may not, and learns nothing: 404', async () => {
            await expect(harness.sources.create(outsider, { ...request(), name: 'By outsider' }))
                .rejects.toBeInstanceOf(NotFoundException);
        });
    });

    describe('syncs', () => {

        const newSync = (member: Principal.User, name: string) => harness.syncs.create(member, source.rid, {
            name, config: { kind: 'table', table: 'tools' }, schedule: null, output: { parentRid: projectRid, name },
        });

        it.each(['admin', 'editor', 'viewer', 'discoverer'] as const)('%s lists them', async (who) => {
            expect((await harness.syncs.list(members()[who], source.rid)).map((found) => found.rid)).toContain(sync.rid);
        });

        it("someone without a grant can't: 404", async () => {
            await expect(harness.syncs.list(outsider, source.rid)).rejects.toBeInstanceOf(NotFoundException);
        });

        it('an editor may create one (write on the source and the output folder)', async () => {
            await expect(newSync(editor, 'Editor sync')).resolves.toMatchObject({ sourceRid: source.rid, createdBy: editor.userRid });
        });

        it.each(['viewer', 'discoverer'] as const)('a %s may not create one: 403, and no dataset is created', async (who) => {
            const before = await harness.library.listChildren(admin, projectRid, FIRST_PAGE);

            await expect(newSync(members()[who], `${who} sync`)).rejects.toBeInstanceOf(ForbiddenException);
            expect(await harness.library.listChildren(admin, projectRid, FIRST_PAGE)).toEqual(before);
        });

        it('someone without a grant may not create one: 404', async () => {
            await expect(newSync(outsider, 'Outsider sync')).rejects.toBeInstanceOf(NotFoundException);
        });
    });
});
