import { Injectable } from '@nestjs/common';
import { Library } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { LibraryDB } from '../../library.db';
import { ResourceRepository } from '../../resource.repository';

import API      = Library.API.Project;
import Project  = Library.Project;
import Resource = Library.Resource;

/** Projects: the Library's roots, plain `library.resource` rows. */
@Injectable()
export class ProjectService {

    constructor(private readonly repository: ResourceRepository) {}



    // Those the principal can discover (RLS).
    public async list(principal: Principal): Promise<Resource.Base[]> {
        const rows = await this.repository.projects(principal);

        return rows.map(LibraryDB.Resource.toBase);
    }



    // RLS lets only workspace admins insert one; a trigger makes them its owner (gatekeeper/005_admins_need_grants.sql).
    public async create(principal: Principal, request: API.Create.Request): Promise<Project> {
        const row = await this.repository.insert(principal, {
            rid:         Project.createRid(),
            type:        'project',
            name:        request.name,
            description: request.description,
            parentRid:   null,
        });

        return LibraryDB.Resource.toProject(row);
    }
}
