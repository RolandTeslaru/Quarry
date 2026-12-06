import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Architecture } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { SchemaMapRepository } from './schema-map.repository';

/** The database's schema map, read from it on each request. Workspace admins only. */
@Injectable()
export class SchemaMapService {

    constructor(private readonly repository: SchemaMapRepository) {}

    async get(principal: Principal.User): Promise<Architecture.SchemaMap> {
        if (principal.workspaceRole !== 'admin')
            throw new ForbiddenException('Requires the workspace admin role');

        return this.repository.get(principal);
    }
}
