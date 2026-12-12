import { ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';
import { type Catalog, Foundations, Gatekeeper, Identity } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireEnv } from '@quarry/platform-kernel/db/table';
import { IdentityDB } from './identity.db';
import { UserRepository } from './user.repository';
import { GroupRepository } from './group.repository';
import { AccessTokenService } from './services/access-token/access-token.service';

/** How long a minted token works: a working day. */
const USER_TOKEN_TTL_MS = 12 * 60 * 60_000;

/** What a minted token carries besides who and why. */
export interface MintedClaims {
    readonly scope?:      Gatekeeper.ResourceScope;
    readonly provenance?: Catalog.Transaction.Provenance;
}

/**
 * Who is in the workspace, and the tokens that prove who's acting: a person's own, from GoTrue, and those minted
 * here for work done as them without their browser — a Forge job's (scoped to its resources), a check run's, an IDE
 * session's, a delegate's calls. Both are HS256 with GoTrue's key and its claims (`sub`, the audience), so one check
 * verifies either, locally, with no network; the member must still be active.
 */
@Injectable()
export class IdentityService {

    private readonly log = System.log.withContext('Identity');



    private secret: Uint8Array | undefined;



    public constructor(
        public readonly accessTokens:     AccessTokenService,
        private readonly userRepository:  UserRepository,
        private readonly groupRepository: GroupRepository,
    ) {}



    // ── Tokens ───────────────────────────────────────────────────────────────────────────────────────────────────────

    public async verifyUserToken(token: string): Promise<Principal.User> {

        let claims: {
            sub?:               string;
            email?:             unknown;
            quarry_via?:        unknown;
            quarry_scope?:      unknown;
            quarry_provenance?: unknown;
        };

        try {
            this.secret ??= new TextEncoder().encode(requireEnv('GOTRUE_JWT_SECRET'));

            ({ payload: claims } = await jwtVerify(token, this.secret, { audience: 'authenticated' }));
        }
        catch {
            throw new UnauthorizedException('Invalid or expired token');
        }

        // GoTrue's `sub` is a UUID; the user's RID wraps it one-to-one.
        let userRid: Identity.User.Rid;

        try {
            userRid = Identity.User.fromAuthId(String(claims.sub));
        }
        catch {
            throw new UnauthorizedException('Invalid token subject');
        }

        const email  = typeof claims.email === 'string' ? claims.email : null;
        const member = await this.resolveMember(userRid, email);

        if (!member || member.deactivated_at)
            throw new ForbiddenException('Not a member of this workspace');

        const via        = typeof claims.quarry_via === 'string' ? claims.quarry_via : undefined;
        const provenance = claims.quarry_provenance as Catalog.Transaction.Provenance | undefined;     // only ever minted here

        if (claims.quarry_scope === undefined) {
            return {
                type:          'user',
                userRid:       member.rid,
                workspaceRole: member.workspace_role,
                via,
                provenance,
            };
        }

        const scope = Gatekeeper.ResourceScope.Schema.safeParse(claims.quarry_scope);

        if (!scope.success)
            throw new UnauthorizedException('Invalid token scope');

        // A scoped token does work for its user within the scope: never what only an admin may.
        return {
            type:          'user',
            userRid:       member.rid,
            workspaceRole: 'member',
            via,
            scope:         scope.data,
            provenance,
        };
    }



    public async mintUserToken(userRid: Identity.User.Rid, via: string, minted: MintedClaims = {}): Promise<string> {

        const { scope, provenance } = minted;

        const claims: Record<string, unknown> = { quarry_via: via };

        if (scope)
            claims.quarry_scope = scope;

        if (provenance)
            claims.quarry_provenance = provenance;

        return new SignJWT(claims)
            .setProtectedHeader({ alg: 'HS256' })
            .setSubject(Foundations.Rid.parse(userRid).locator)
            .setAudience('authenticated')
            .setIssuedAt()
            .setExpirationTime(Math.floor((Date.now() + USER_TOKEN_TTL_MS) / 1000))
            .sign(this.secret ??= new TextEncoder().encode(requireEnv('GOTRUE_JWT_SECRET')));
    }



    // ── Membership ───────────────────────────────────────────────────────────────────────────────────────────────────

    public async resolveMember(userRid: Identity.User.Rid, email: string | null): Promise<IdentityDB.User.Row | null> {

        const existing = await this.userRepository.get(Principal.SELF('auth.resolveMember'), userRid);

        if (existing)
            return existing;

        // Only the configured first administrator can join without an existing membership.
        const bootstrap = process.env.QUARRY_BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();

        if (!bootstrap || !email || email.toLowerCase() !== bootstrap)
            return null;

        const admin = await this.userRepository.insertFirstAdmin(Principal.SELF('auth.bootstrapAdmin'), {
            rid:         userRid,
            email,
            displayName: email.split('@')[0],
        });

        if (admin)
            this.log.info(`Bootstrapped first workspace admin: ${email}`);

        return admin;
    }



    public async getUser(principal: Principal, userRid: Identity.User.Rid): Promise<Identity.User> {

        const row = await this.userRepository.get(principal, userRid);

        if (!row)
            throw new NotFoundException('Not found');

        return IdentityDB.User.toDomain(row);
    }



    public async me(principal: Principal.User): Promise<Identity.User> {

        const row = await this.userRepository.get(principal, principal.userRid);

        if (!row)
            throw new ForbiddenException('Not a member of this workspace');

        return IdentityDB.User.toDomain(row);
    }



    public async listUsers(principal: Principal.User): Promise<Identity.User[]> {

        const rows = await this.userRepository.list(principal);

        return rows.map(IdentityDB.User.toDomain);
    }



    public async listGroups(principal: Principal.User): Promise<Identity.Group[]> {

        const rows = await this.groupRepository.list(principal);

        return rows.map(IdentityDB.Group.toDomain);
    }
}
