import { Injectable, NotFoundException } from '@nestjs/common';
import { Library } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { LibraryDB } from '../../library.db';
import { ResourceRepository } from '../../resource.repository';

import API      = Library.API.Folder;
import Folder   = Library.Folder;
import Resource = Library.Resource;

/** Folders: plain `library.resource` rows under a project or another folder. */
@Injectable()
export class FolderService {

    constructor(private readonly repository: ResourceRepository) {}



    public async create(principal: Principal, request: API.Create.Request): Promise<Folder> {
        const row = await this.repository.insert(principal, {
            rid:         Folder.createRid(),
            type:        'folder',
            name:        request.name,
            description: request.description,
            parentRid:   request.parentRid,
        });

        return LibraryDB.Resource.toFolder(row);
    }



    // `/Project/folder/name`, missing folders created as `mkdir -p` would, with `flags` (an existing one is left as
    // it is). The project must exist: 404 otherwise.
    public async ensure(principal: Principal, path: string, flags: Partial<Resource.Flags> = {}): Promise<Resource.Base> {

        const names  = Resource.parsePath(path).map(name => Resource.Name.parse(name));
        const folder = await this.repository.ensureFolders(principal, names, flags);

        if (!folder)
            throw new NotFoundException('Not found');

        return LibraryDB.Resource.toBase(folder);
    }
}
