import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { Foundations, Identity } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { getContainsPattern } from '@quarry/platform-kernel/db/like';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { IdentityDB } from './identity.db';

import API        = Identity.API.Users;
import Pagination = Foundations.Pagination;

const SORTS = {
    displayName: sql`lower(display_name)`,
    email:       sql`lower(email)`,
    createdAt:   sql`created_at`,
};

/** Row operations on identity.user. */
@Injectable()
export class UserRepository extends Repository<IdentityDB.Tables> {

    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Identity.User.Rid): Promise<IdentityDB.User.Row | null> {
        const row = await this.trx
            .selectFrom('identity.user')
            .selectAll()
            .where('rid', '=', rid)
            .executeTakeFirst();

        return row ?? null;
    }



    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal, request: API.List.Request): Promise<API.List.Response> {

        const { query, sort, internal, offset, limit } = request;

        let matches = this.trx
            .selectFrom('identity.user')
            .selectAll()
            .where('internal', '=', internal);

        if (query) {
            const pattern = getContainsPattern(query);

            matches = matches.where(eb => eb.or([
                eb('display_name', 'ilike', pattern),
                eb('email', 'ilike', pattern),
            ]));
        }

        const rows = await matches
            .orderBy(SORTS[sort.by], sort.direction)
            .orderBy('rid')
            .offset(offset)
            .limit(limit + 1)
            .execute();

        const { items, nextOffset } = Pagination.Offset.toPage(rows, request);

        return {
            users: items.map(IdentityDB.User.toDomain),
            nextOffset,
        };
    }



    @Transactional()
    @Repository.Operation()
    public async getAll(principal: Principal): Promise<IdentityDB.User.Row[]> {
        return this.trx
            .selectFrom('identity.user')
            .selectAll()
            .orderBy('display_name')
            .execute();
    }



    /**
     * Creates the member as admin only if the workspace has none yet — the
     * bootstrap path for the very first login. Returns null if an admin exists.
     */
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async insertFirstAdmin(principal: Principal.Service, values: {
        rid:         Identity.User.Rid;
        email:       string;
        displayName: string;
    }): Promise<IdentityDB.User.Row | null> {
        // Serialises concurrent first logins: only one can become the first admin.
        await this.trx.selectFrom('identity.user').select('rid').forUpdate().execute();

        const admin = await this.trx
            .selectFrom('identity.user')
            .select('rid')
            .where('workspace_role', '=', 'admin')
            .executeTakeFirst();

        if (admin)
            return null;

        return this.trx
            .insertInto('identity.user')
            .values({
                rid:            values.rid,
                email:          values.email,
                display_name:   values.displayName,
                workspace_role: 'admin',
            })
            .onConflict((oc) => oc.column('rid').doUpdateSet({ workspace_role: 'admin' }))
            .returningAll()
            .executeTakeFirstOrThrow();
    }



    @Transactional()
    @Repository.Operation()
    public async insert(principal: Principal, values: {
        rid:           Identity.User.Rid;
        email:         string;
        displayName:   string;
        workspaceRole: Identity.User.WorkspaceRole;
    }): Promise<IdentityDB.User.Row> {
        return this.trx
            .insertInto('identity.user')
            .values({
                rid:            values.rid,
                email:          values.email,
                display_name:   values.displayName,
                workspace_role: values.workspaceRole,
            })
            .returningAll()
            .executeTakeFirstOrThrow();
    }
}
