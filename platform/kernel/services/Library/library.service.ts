import { ForbiddenException, Injectable, NotFoundException, NotImplementedException } from '@nestjs/common';
import { Library, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { LibraryDB } from './library.db';
import { LineageService } from './lineage.service';
import { ResourceRepository } from './resource.repository';

/**
 * Library is plain rows, so row-level security decides who may do what: a
 * resource you can't discover isn't there (404), a write you may not make is
 * refused (403). See database.md §8 for the policies.
 */
@Injectable()
export class LibraryService {

    constructor(
        private readonly repository: ResourceRepository,
        public readonly lineage:     LineageService,
    ) {}

    /** Projects the principal can discover (RLS). */
    async listProjects(principal: Principal): Promise<Library.Resource.Base[]> {
        const rows = await this.repository.projects(principal);

        return rows.map(LibraryDB.Resource.toBase);
    }

    /** Projects are roots: RLS lets only workspace admins insert one (gatekeeper.md §10). */
    async createProject(principal: Principal, request: Library.API.Project.Create.Request): Promise<Library.Project> {
        const row = await this.repository.insert(principal, {
            rid:         Library.Project.createRid(),
            type:        'project',
            name:        request.name,
            description: request.description,
            parentRid:   null,
        });

        return LibraryDB.Resource.toProject(row);
    }

    async createFolder(principal: Principal, request: Library.API.Folder.Create.Request): Promise<Library.Folder> {
        const row = await this.repository.insert(principal, {
            rid:         Library.Folder.createRid(),
            type:        'folder',
            name:        request.name,
            description: request.description,
            parentRid:   request.parentRid,
        });

        return LibraryDB.Resource.toFolder(row);
    }

    async get(principal: Principal, rid: Library.Resource.Rid): Promise<Library.Resource.Base> {
        const row = await this.repository.get(principal, rid);          // live rows only

        if (!row)
            throw new NotFoundException('Not found');

        return LibraryDB.Resource.toBase(row);
    }

    /** An app opening the resource's page — the open recorded with the read (audit). Only users open pages. */
    async open(principal: Principal, rid: Library.Resource.Rid, application: Platform.Application.Id): Promise<Library.Resource.Base> {
        if (principal.type !== 'user')
            throw new ForbiddenException('Only users open pages');

        const row = await this.repository.open(principal, rid, application);

        if (!row)
            throw new NotFoundException('Not found');

        return LibraryDB.Resource.toBase(row);
    }

    /** The live resource at `/Project/folder/name`; 404 if there's none, or it (or a folder on the way) is hidden. */
    async getByPath(principal: Principal, path: string): Promise<Library.Resource.Base> {
        const resource = await this.findByPath(principal, path);

        if (!resource)
            throw new NotFoundException('Not found');

        return resource;
    }

    /** Like getByPath, but null when nothing the principal can see is there. */
    async findByPath(principal: Principal, path: string): Promise<Library.Resource.Base | null> {
        const row = await this.repository.getByPath(principal, Library.Resource.parsePath(path));

        if (!row)
            return null;

        return LibraryDB.Resource.toBase(row);
    }

    /**
     * Where a new resource at this path goes: its parent and its name. Folders missing on the way are created, as
     * `mkdir -p` would; the project must exist (404 otherwise), since only workspace admins create one.
     */
    async ensureDestination(principal: Principal, path: string): Promise<{ parentRid: Library.Resource.Rid; name: string }> {

        const names  = Library.Resource.parsePath(path).map(name => Library.Resource.Name.parse(name));
        const parent = await this.repository.ensureFolders(principal, names.slice(0, -1));

        if (!parent)
            throw new NotFoundException('Not found');

        return { parentRid: parent.rid, name: names.at(-1)! };
    }

    /**
     * The folder at this path, or created with any missing on the way as `mkdir -p` would: with these flags if it's
     * created, as it is if it exists. The project must exist (404 otherwise).
     */
    public async ensureFolder(
        principal: Principal,
        path:      string,
        flags:     Partial<Library.Resource.Flags> = {},
    ): Promise<Library.Resource.Base> {

        const names  = Library.Resource.parsePath(path).map(name => Library.Resource.Name.parse(name));
        const folder = await this.repository.ensureFolders(principal, names, flags);

        if (!folder)
            throw new NotFoundException('Not found');

        return LibraryDB.Resource.toBase(folder);
    }

    /** Root first — ancestors the principal can't discover are left out (RLS). */
    async path(principal: Principal, rid: Library.Resource.Rid): Promise<Library.Resource.Base[]> {
        const rows = await this.repository.path(principal, rid);

        if (rows.at(-1)?.rid !== rid)                                   // the resource itself is hidden
            throw new NotFoundException('Not found');

        return rows.map(LibraryDB.Resource.toBase);
    }

    /** The project the resource is in: the root of its path (itself, for a project). */
    public async getProjectOf(principal: Principal, rid: Library.Resource.Rid): Promise<Library.Resource.Base> {
        const [project] = await this.path(principal, rid);

        return project;
    }

    /** The children the principal can discover (RLS), flagged hidden ones only if asked; 404 if the parent itself can't be seen. */
    async children(principal: Principal, parentRid: Library.Resource.Rid, includeHidden = false): Promise<Library.Resource.Base[]> {
        await this.get(principal, parentRid);

        const rows = await this.repository.children(principal, parentRid, includeHidden);

        return rows.map(LibraryDB.Resource.toBase);
    }

    /** Write on it (RLS), as a rename. */
    async setFlag(principal: Principal, rid: Library.Resource.Rid, flag: Library.Resource.Flag, on: boolean): Promise<void> {
        await this.repository.setFlag(principal, rid, flag, on);
    }

    async rename(principal: Principal, rid: Library.Resource.Rid, name: string): Promise<void> {
        await this.repository.rename(principal, rid, name);
    }

    /** RLS needs write on the resource and on the new parent. */
    async move(principal: Principal, rid: Library.Resource.Rid, parentRid: Library.Resource.Rid): Promise<void> {
        await this.repository.move(principal, rid, parentRid);
    }

    async trash(principal: Principal, rid: Library.Resource.Rid): Promise<void> {
        await this.repository.trash(principal, rid);
    }

    // What the principal can see in the trash (RLS), newest first.
    async listTrash(principal: Principal): Promise<Library.Resource.Base[]> {
        const rows = await this.repository.trashed(principal);

        return rows.map(LibraryDB.Resource.toBase);
    }

    async restore(principal: Principal, rids: Library.Resource.Rid[]): Promise<void> {
        await this.repository.restore(principal, rids);
    }

    // Not built yet: purging deletes each resource, everything under it, and their data in every service.
    async purge(principal: Principal, rids: Library.Resource.Rid[]): Promise<void> {
        throw new NotImplementedException('Purging isn’t built yet');
    }
}
