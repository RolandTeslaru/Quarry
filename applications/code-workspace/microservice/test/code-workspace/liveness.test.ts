import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import type { Request, Response } from 'express';
import { CodeWorkspaceService } from '@quarry/code-workspace-microservice/code-workspace.service';
import { GitService } from '@quarry/code-workspace-microservice/services/git/git.service';
import { CodeWorkspaceHarness, createWorkspace } from '../support/code-workspace-fixtures';

/**
 * Work on a Code Workspace that isn't a repository call — an IDE session, its
 * token, Git — needs the workspace live: @SecurityGate's assert refuses a trashed
 * one, as Gatekeeper's asserts refuse anything trashed unless told otherwise.
 */
/** Never read: the gate refuses first. */
const request = {} as Request;
const response = {} as Response;

describe('a trashed workspace', () => {

    let harness: CodeWorkspaceHarness;
    let service: CodeWorkspaceService;
    let admin: Principal.User;

    beforeAll(async () => {
        harness = await CodeWorkspaceHarness.start();
        service = harness.get(CodeWorkspaceService);
        admin = await harness.createUser();
    });

    afterAll(async () => {
        await harness.stop();
    });

    async function trashedWorkspace() {
        const workspace = await createWorkspace(harness, admin);

        await harness.trash(admin, workspace.rid);

        return workspace;
    }

    it("opens no session — 404 before the worker is ever asked", async () => {
        const { rid } = await trashedWorkspace();

        await expect(service.ideSessions.open(admin, rid)).rejects.toBeInstanceOf(NotFoundException);
        await expect(service.ideSessions.restart(admin, rid)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('mints no session token for it', async () => {
        const { rid } = await trashedWorkspace();

        await expect(service.ideSessions.getSessionCredentials(Principal.delegate(admin.userRid, 'test'), rid)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('serves no Git — neither a fetch nor a push', async () => {
        const { rid } = await trashedWorkspace();

        await expect(harness.get(GitService).serveFetch(admin, rid, request, response, 'info/refs')).rejects.toBeInstanceOf(NotFoundException);
        await expect(harness.get(GitService).servePush(admin, rid, request, response, 'git-receive-pack')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('is the same 404 inside a trashed project', async () => {
        const { rid, projectRid } = await createWorkspace(harness, admin);

        await harness.trash(admin, projectRid);

        await expect(harness.get(GitService).serveFetch(admin, rid, request, response, 'info/refs')).rejects.toBeInstanceOf(NotFoundException);
    });
});

describe('a live workspace', () => {

    let harness: CodeWorkspaceHarness;
    let service: CodeWorkspaceService;
    let admin: Principal.User;

    beforeAll(async () => {
        harness = await CodeWorkspaceHarness.start();
        service = harness.get(CodeWorkspaceService);
        admin = await harness.createUser();
    });

    afterAll(async () => {
        await harness.stop();
    });

    it('mints a session token for a reader, as them', async () => {
        const { rid, projectRid } = await createWorkspace(harness, admin);
        const viewer = await harness.createUser('member');

        await harness.grant(admin, projectRid, viewer, 'viewer');

        const credentials = await service.ideSessions.getSessionCredentials(Principal.delegate(viewer.userRid, 'test'), rid);

        expect(credentials.token.split('.')).toHaveLength(3);
        expect(credentials.user.email).toContain(viewer.userRid);
    });

    it('requires write access to run a command in the IDE session', async () => {

        const { rid, projectRid } = await createWorkspace(harness, admin);
        const viewer              = await harness.createUser('member');

        await harness.grant(admin, projectRid, viewer, 'viewer');

        await expect(service.ideSessions.exec(viewer, rid, { command: ['pwd'] }))
            .rejects.toBeInstanceOf(ForbiddenException);
    });

    it("refuses a reader's push; hides it from an outsider", async () => {
        const { rid, projectRid } = await createWorkspace(harness, admin);
        const viewer = await harness.createUser('member');
        const outsider = await harness.createUser('member');

        await harness.grant(admin, projectRid, viewer, 'viewer');

        await expect(harness.get(GitService).servePush(viewer, rid, request, response, 'git-receive-pack')).rejects.toBeInstanceOf(ForbiddenException);
        await expect(harness.get(GitService).serveFetch(outsider, rid, request, response, 'info/refs')).rejects.toBeInstanceOf(NotFoundException);
        await expect(service.ideSessions.getSessionCredentials(Principal.delegate(outsider.userRid, 'test'), rid)).rejects.toBeInstanceOf(NotFoundException);
    });
});
