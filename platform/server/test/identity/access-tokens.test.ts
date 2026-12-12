import { createHash } from 'node:crypto';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Dataset, type Identity } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { db } from '@quarry/platform-kernel/db/pool';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';
import { MainServerHarness } from '../support/main-server-fixtures';

const request: Identity.API.AccessToken.Create.Request = {
    name:  'Dataset Preview',
    scope: {
        catalog: {
            default:   'none',
            resources: {
                [Dataset.createRid()]: 'read',
            },
        },
    },
};



describe('personal access tokens', () => {

    let harness:  MainServerHarness;
    let identity: IdentityService;

    beforeAll(async () => {
        harness  = await MainServerHarness.start();
        identity = harness.get(IdentityService);
    });

    afterAll(async () => {
        await harness.stop();
    });



    it('returns the secret once and records creation and revocation without it', async () => {

        const user      = await harness.createUser('member');
        const expiresAt = new Date('2040-01-01T00:00:00Z');

        const { accessToken, token } = await identity.accessTokens.create(user, {
            ...request,
            expiresAt,
        });

        expect(token.startsWith(accessToken.prefix)).toBe(true);
        expect(accessToken.prefix).not.toEqual(token);
        expect(accessToken.userRid).toBe(user.userRid);
        expect(accessToken.expiresAt).toEqual(expiresAt);
        expect(accessToken.scope).toEqual(request.scope);
        expect(accessToken).not.toHaveProperty('hash');
        expect(accessToken).not.toHaveProperty('token');

        const stored = await sql<{ hash: Buffer }>`
            SELECT hash FROM identity.access_token WHERE rid = ${accessToken.rid}
        `.execute(db());

        expect(stored.rows[0].hash).toEqual(createHash('sha256').update(token).digest());

        const revoked = await identity.accessTokens.revoke(user, accessToken.rid);

        expect(revoked.revokedAt).toBeInstanceOf(Date);
        expect(revoked).toEqual({
            ...accessToken,
            revokedAt: revoked.revokedAt,
        });
        expect(await identity.accessTokens.list(user)).toEqual([revoked]);

        const events = await sql<{ detail: unknown }>`
            SELECT detail FROM audit.access_event
             WHERE resource_rid = ${accessToken.rid} AND user_rid = ${user.userRid}
             ORDER BY id
        `.execute(db());

        expect(events.rows.map(event => event.detail)).toEqual([
            { op: 'create' },
            { op: 'revoke' },
        ]);
    });



    it('hides another member’s tokens even from a workspace admin', async () => {

        const owner = await harness.createUser('member');
        const admin = await harness.createUser('admin');

        const { accessToken } = await identity.accessTokens.create(owner, request);

        expect(await identity.accessTokens.list(admin)).toEqual([]);
        await expect(identity.accessTokens.revoke(admin, accessToken.rid)).rejects.toBeInstanceOf(NotFoundException);
        expect(await identity.accessTokens.list(owner)).toEqual([accessToken]);
    });



    it.each(['forge-job', 'ide', 'check'])('refuses token management through %s', async via => {

        const user            = await harness.createUser('member');
        const { accessToken } = await identity.accessTokens.create(user, request);

        const caller: Principal.User = {
            ...user,
            via,
        };

        await expect(identity.accessTokens.create(caller, request)).rejects.toBeInstanceOf(ForbiddenException);
        await expect(identity.accessTokens.list(caller)).rejects.toBeInstanceOf(ForbiddenException);
        await expect(identity.accessTokens.revoke(caller, accessToken.rid)).rejects.toBeInstanceOf(ForbiddenException);
    });
});
