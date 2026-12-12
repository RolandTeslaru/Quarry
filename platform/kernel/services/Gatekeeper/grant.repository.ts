import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import type { Gatekeeper, Library } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireAffected } from '@quarry/platform-kernel/db/errors';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { GatekeeperDB } from './gatekeeper.db';

/** Grants, and the one query that answers every permission check. */
@Injectable()
export class GrantRepository extends Repository<GatekeeperDB.Tables> {

    @Transactional()
    @Repository.Operation({ accepts: ['user', 'delegate'] })
    public async getEffectiveRanks(
        principal: Principal.User | Principal.Delegate,
        rids:      Library.Resource.Rid[],
    ): Promise<Map<Library.Resource.Rid, Gatekeeper.Role.Rank>> {

        if (rids.length === 0)
            return new Map();

        const { rows } = await sql<{
            resource_rid: Library.Resource.Rid;
            rank:         Gatekeeper.Role.Rank;
        }>`
            select resource_rid, rank
              from gatekeeper.effective_ranks(${rids}::foundations.rid[], ${principal.userRid}::identity.user_rid)
        `.execute(this.trx);

        return new Map(rows.map((row) => [row.resource_rid, row.rank]));
    }



    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal, rid: Library.Resource.Rid): Promise<GatekeeperDB.RoleGrant.Row[]> {
        return this.trx
            .selectFrom('gatekeeper.role_grant')
            .selectAll()
            .where('resource_rid', '=', rid)
            .orderBy('granted_at')
            .execute();
    }



    @Transactional()
    @Repository.Operation()
    public async putMany(principal: Principal, grants: Pick<Gatekeeper.Grant, 'resourceRid' | 'subject' | 'role'>[]): Promise<GatekeeperDB.RoleGrant.Row[]> {
        const rows: GatekeeperDB.RoleGrant.Row[] = [];

        for (const { resourceRid, subject, role } of grants)
            rows.push(await this.put(principal, resourceRid, subject, role));     // joins this transaction

        return rows;
    }



    /**
     * Sets the subject's role on the resource — one upsert on (resource, subject),
     * so concurrent puts don't collide and the row keeps its identity.
     */
    @Transactional()
    @Repository.Operation()
    public async put(principal: Principal, rid: Library.Resource.Rid, subject: Gatekeeper.Grant.Subject, role: Gatekeeper.Role.Name): Promise<GatekeeperDB.RoleGrant.Row> {
        const grantedBy = Principal.actorOf(principal);

        return this.trx
            .insertInto('gatekeeper.role_grant')
            .values({
                resource_rid: rid,
                user_rid:     subject.type === 'user'  ? subject.userRid  : null,
                group_rid:    subject.type === 'group' ? subject.groupRid : null,
                role,
                granted_by:   grantedBy,
            })
            .onConflict((oc) => (subject.type === 'user'
                ? oc.columns(['resource_rid', 'user_rid']).where('user_rid', 'is not', null)       // matches role_grant_user
                : oc.columns(['resource_rid', 'group_rid']).where('group_rid', 'is not', null))    // matches role_grant_group
                .doUpdateSet({ role, granted_by: grantedBy, granted_at: new Date() }))
            .returningAll()
            .executeTakeFirstOrThrow();
    }



    @Transactional()
    @Repository.Operation()
    public async revoke(principal: Principal, rid: Library.Resource.Rid, subject: Gatekeeper.Grant.Subject): Promise<void> {
        await this.delete(rid, subject);
    }



    /** No grant, or not yours to revoke (RLS) — 404 either way. */
    private async delete(rid: Library.Resource.Rid, subject: Gatekeeper.Grant.Subject): Promise<void> {
        requireAffected(await this.trx
            .deleteFrom('gatekeeper.role_grant')
            .where('resource_rid', '=', rid)
            .$call((query) => subject.type === 'user'
                ? query.where('user_rid', '=', subject.userRid)
                : query.where('group_rid', '=', subject.groupRid))
            .executeTakeFirstOrThrow());
    }
}
