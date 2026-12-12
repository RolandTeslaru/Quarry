import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Identity } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { json } from '@quarry/platform-kernel/db/table';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { IdentityDB } from '../../identity.db';

import API         = Identity.API.AccessToken;
import AccessToken = Identity.AccessToken;
import Meta        = IdentityDB.AccessToken.Meta;

const columns = [
    'rid',
    'user_rid',
    'name',
    'prefix',
    'scope',
    'created_at',
    'expires_at',
    'last_used_at',
    'revoked_at',
] as const;



@Injectable()
export class AccessTokenRepository extends Repository<IdentityDB.Tables> {

    @Transactional()
    @Repository.Operation({ accepts: ['user'] })
    public async insert(
        principal: Principal.User,
        request:   API.Create.Request,
        prefix:    string,
        hash:      Buffer,
    ): Promise<Meta> {

        const { name, scope, expiresAt } = request;

        return this.trx
            .insertInto('identity.access_token')
            .values({
                rid:        AccessToken.createRid(),
                user_rid:   principal.userRid,
                name,
                prefix,
                hash,
                scope:      json(scope),
                expires_at: expiresAt ?? null,
            })
            .returning(columns)
            .executeTakeFirstOrThrow();
    }



    @Transactional()
    @Repository.Operation({ accepts: ['user'] })
    public async list(principal: Principal.User): Promise<Meta[]> {
        return this.trx
            .selectFrom('identity.access_token')
            .select(columns)
            .orderBy('created_at', 'desc')
            .execute();
    }



    @Transactional()
    @Repository.Operation({ accepts: ['user'] })
    public async revoke(principal: Principal.User, rid: AccessToken.Rid): Promise<Meta> {

        return this.trx
            .updateTable('identity.access_token')
            .set({ revoked_at: new Date() })
            .where('rid', '=', rid)
            .where('revoked_at', 'is', null)
            .returning(columns)
            .executeTakeFirstOrThrow();
    }
}
