import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Gatekeeper, type Identity, Library } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { assertLive } from '@quarry/platform-kernel/db/transactional';
import { AuditService } from '@quarry/platform-kernel/services/Audit/audit.service';
import { GatekeeperDB } from './gatekeeper.db';
import { GrantRepository } from './grant.repository';
import { RequestMemo } from './request-memo';

import Action   = Gatekeeper.Action;
import Role     = Gatekeeper.Role;
import Resource = Library.Resource;

// A service principal acts as the owner of everything.
const OWNER: Role.Rank = 4;

// No grant: not even discover.
const NONE: Role.Rank = 0;

export interface AssertOptions {
    readonly allowTrashed?: boolean;      // acting on what's in the trash on purpose: cancel, cleanup, restore
}


// Answers "may this principal do this action on this resource?" for every service (docs/design/gatekeeper.md).
// A check, in order:
//
//   1. A service principal is the owner of everything: no query.
//   2. A user's or delegate's rank on each resource: remembered for the request, else read in one query for all.
//   3. A scoped token's user gets no more than its scope allows.
//   4. An assert then wants each resource live, unless told otherwise: a trashed one is a 404, as a missing one is.
//
// Grants are rows, so RLS decides who may change them: read to list, manage to grant or revoke.
@Injectable()
export class GatekeeperService {

    public constructor(
        private readonly repository: GrantRepository,
        private readonly audit:      AuditService,
    ) {}



    public async rank(principal: Principal, rid: Resource.Rid): Promise<Role.Rank> {

        const ranks = await this.getRanks(principal, [rid]);

        return ranks[rid];
    }



    public async can(principal: Principal, action: Action.Name, rid: Resource.Rid): Promise<boolean> {

        const rank = await this.rank(principal, rid);

        return Action.isAllowed(rank, action);
    }



    public async assert(principal: Principal, action: Action.Name, rid: Resource.Rid, options: AssertOptions = {}): Promise<void> {
        await this.assertAll(principal, action, [rid], options);
    }



    // The first refused is recorded and throws. One query for any number, and one more for liveness.
    public async assertAll(
        principal: Principal,
        action:    Action.Name,
        rids:      Iterable<Resource.Rid>,
        options:   AssertOptions = {},
    ): Promise<void> {

        const { allowTrashed = false } = options;

        const ranks = await this.getRanks(principal, rids);

        for (const rid of rids) {
            const rank = ranks[rid];

            if (Action.isAllowed(rank, action))
                continue;

            await this.refuse(principal, action, rid, rank);
        }

        if (!allowTrashed)
            await assertLive(rids);
    }



    // Which of these the principal may act on. One query for any number.
    public async filter<R extends Resource.Rid>(principal: Principal, action: Action.Name, rids: R[]): Promise<Set<R>> {

        const ranks = await this.getRanks(principal, rids);

        const allowed = new Set<R>();

        for (const rid of rids)
            if (Action.isAllowed(ranks[rid], action))
                allowed.add(rid);

        return allowed;
    }



    public async listGrants(principal: Principal, rid: Resource.Rid): Promise<Gatekeeper.Grant[]> {

        const rows = await this.repository.list(principal, rid);

        return rows.map(GatekeeperDB.RoleGrant.toDomain);
    }



    public async grant(
        principal: Principal,
        rid:       Resource.Rid,
        subject:   Gatekeeper.Grant.Subject,
        role:      Role.Name,
    ): Promise<Gatekeeper.Grant> {

        const row = await this.repository.put(principal, rid, subject, role);

        return GatekeeperDB.RoleGrant.toDomain(row);
    }



    // Several grants, all or none.
    public async grantMany(principal: Principal, grants: Pick<Gatekeeper.Grant, 'resourceRid' | 'subject' | 'role'>[]): Promise<Gatekeeper.Grant[]> {

        const rows = await this.repository.putMany(principal, grants);

        return rows.map(GatekeeperDB.RoleGrant.toDomain);
    }



    public async revoke(principal: Principal, rid: Resource.Rid, subject: Gatekeeper.Grant.Subject): Promise<void> {
        await this.repository.revoke(principal, rid, subject);
    }



    // Recorded either way (audit `denied`). NotFound if the principal can't even discover it: don't reveal it exists.
    private async refuse(principal: Principal, action: Action.Name, rid: Resource.Rid, rank: Role.Rank): Promise<never> {

        await this.audit.recordDenied(principal, rid, action);

        if (!Action.isAllowed(rank, 'discover'))
            throw new NotFoundException('Not found');

        throw new ForbiddenException(`Requires ${action} access`);
    }



    private async getRanks(principal: Principal, rids: Iterable<Resource.Rid>): Promise<Record<Resource.Rid, Role.Rank>> {

        if (principal.type === 'service')
            return getOwnerRanks(rids);

        const ranks = await this.getGrantedRanks(principal, rids);

        // The user's own ranks are what's remembered; a scoped token gets no more than its scope allows.
        if (principal.type === 'user' && principal.scope) {
            for (const rid of rids) {
                const cap = Gatekeeper.ResourceScope.getRankCap(principal.scope, rid);

                if (cap < ranks[rid])
                    ranks[rid] = cap;
            }
        }

        return ranks;
    }



    // What the user's grants give, before any scope. Remembered ones first; the rest in one query, then remembered.
    private async getGrantedRanks(
        principal: Principal.User | Principal.Delegate,
        rids:      Iterable<Resource.Rid>,
    ): Promise<Record<Resource.Rid, Role.Rank>> {

        const { userRid } = principal;

        const ranks:   Record<Resource.Rid, Role.Rank> = {};
        const missing: Resource.Rid[]                  = [];

        for (const rid of rids) {
            const remembered = RequestMemo.get(getMemoKey(userRid, rid));

            if (remembered === undefined)
                missing.push(rid);
            else
                ranks[rid] = remembered;
        }

        if (missing.length === 0)
            return ranks;

        const fetched = await this.repository.getEffectiveRanks(principal, missing);

        for (const rid of missing) {
            const rank = fetched.get(rid) ?? NONE;

            ranks[rid] = rank;

            RequestMemo.set(getMemoKey(userRid, rid), rank);
        }

        return ranks;
    }
}



function getOwnerRanks(rids: Iterable<Resource.Rid>): Record<Resource.Rid, Role.Rank> {

    const ranks: Record<Resource.Rid, Role.Rank> = {};

    for (const rid of rids)
        ranks[rid] = OWNER;

    return ranks;
}



function getMemoKey(userRid: Identity.User.Rid, rid: Resource.Rid): string {
    return `${userRid}|${rid}`;
}
