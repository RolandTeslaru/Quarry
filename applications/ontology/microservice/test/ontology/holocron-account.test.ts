import { NotFoundException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Identity, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';
import { OntologyHarness } from '../support/ontology-fixtures';

const HOLOCRON_RID = Identity.InternalUser.Holocron.RID;
const PROJECT_RID  = Ontology.Holocron.PROJECT_RID;


// Holocron's account and its project, as the migrations seed them.
describe("Holocron's account and project", () => {

    let harness: OntologyHarness;
    let identity: IdentityService;

    const holocron: Principal.User = { type: 'user', userRid: HOLOCRON_RID, workspaceRole: 'member' };

    beforeAll(async () => {
        harness = await OntologyHarness.start();
        identity = harness.get(IdentityService);
    });

    afterAll(async () => {
        await harness.stop();
    });



    it('is an internal member, with no login: the server mints its tokens', async () => {
        const token = await identity.mintUserToken(HOLOCRON_RID, 'forge-job');
        const principal = await identity.verifyUserToken(token);

        expect(principal).toMatchObject({ userRid: HOLOCRON_RID, workspaceRole: 'member', via: 'forge-job' });
        expect(await identity.getUser(principal, HOLOCRON_RID)).toMatchObject({ displayName: 'Holocron', internal: true });
    });

    it('owns its project: it writes there', async () => {
        const project = await harness.library.get(holocron, PROJECT_RID);

        expect(project).toMatchObject({ type: 'project', name: 'Holocron', parentRid: null });
        await expect(harness.createDataset(holocron, PROJECT_RID, 'merged', null)).resolves.toBeDefined();
    });

    it("hides its project from members, who aren't granted on it", async () => {
        const member = await harness.createUser('member');

        await expect(harness.library.get(member, PROJECT_RID)).rejects.toBeInstanceOf(NotFoundException);
        await expect(harness.createDataset(member, PROJECT_RID, 'intruder', null)).rejects.toThrow();
    });

    it("is no admin: other projects stay closed to it", async () => {
        const admin = await harness.createUser();
        const projectRid = await harness.createProject(admin);

        await expect(harness.library.get(holocron, projectRid)).rejects.toBeInstanceOf(NotFoundException);
    });
});
