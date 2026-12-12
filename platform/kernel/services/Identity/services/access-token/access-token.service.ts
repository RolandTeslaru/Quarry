import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Identity } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { RequirePersonalSession } from '@quarry/platform-kernel/auth/require-user-principal';
import { IdentityDB } from '../../identity.db';
import { AccessTokenRepository } from './access-token.repository';

import API         = Identity.API.AccessToken;
import AccessToken = Identity.AccessToken;

const TOKEN_PREFIX = 'quarry_pat_';
const TOKEN_BYTES  = 32;
const PREFIX_CHARS = TOKEN_PREFIX.length + 6;



@Injectable()
export class AccessTokenService {

    public constructor(private readonly repository: AccessTokenRepository) {}



    @RequirePersonalSession()
    @Transactional()
    public async create(principal: Principal.User, request: API.Create.Request): Promise<API.Create.Response> {

        const token  = TOKEN_PREFIX + randomBytes(TOKEN_BYTES).toString('base64url');
        const prefix = token.slice(0, PREFIX_CHARS);
        const hash   = createHash('sha256').update(token).digest();

        const row = await this.repository.insert(principal, request, prefix, hash);

        return {
            accessToken: IdentityDB.AccessToken.toDomain(row),
            token,
        };
    }



    @RequirePersonalSession()
    @Transactional()
    public async list(principal: Principal.User): Promise<AccessToken[]> {

        const rows = await this.repository.list(principal);

        return rows.map(IdentityDB.AccessToken.toDomain);
    }



    @RequirePersonalSession()
    @Transactional()
    public async revoke(principal: Principal.User, rid: AccessToken.Rid): Promise<AccessToken> {

        const row = await this.repository.revoke(principal, rid);

        return IdentityDB.AccessToken.toDomain(row);
    }
}
