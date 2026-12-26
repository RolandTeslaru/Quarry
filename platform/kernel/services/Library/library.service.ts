import { Injectable, NotFoundException } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import type { z } from 'zod';
import { Library, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { RequireUserPrincipal } from '@quarry/platform-kernel/auth/require-user-principal';
import { LibraryDB } from './library.db';
import { LineageService } from './lineage.service';
import { ResourceRepository } from './resource.repository';
import { FolderService } from './services/folder/folder.service';
import { TrashService } from './services/trash/trash.service';

import Resource = Library.Resource;

/**
 * The Library's facade: what any resource has, whatever its type. Projects, folders and the trash are their own
 * services (services/), reached from other applications only through here. Library is plain rows, so row-level security
 * decides who may do what: a resource you can't discover isn't there (404), a write you may not make is refused
 * (403). See database.md §8 for the policies.
 */
@Injectable()
export class LibraryService {

    public constructor(
        private readonly repository:   ResourceRepository,
        private readonly folders:      FolderService,
        private readonly trashService: TrashService,
        public readonly lineage:       LineageService,
    ) {}



    public async get(principal: Principal, rid: Resource.Rid): Promise<Resource.Base> {
        const row = await this.repository.get(principal, rid);

        if (!row)
            throw new NotFoundException('Not found');

        return LibraryDB.Resource.toBase(row);
    }



    // The live ones the principal can discover: the others are left out.
    public async getMany(principal: Principal, rids: Resource.Rid[]): Promise<Resource.Base[]> {
        const rows = await this.repository.getMany(principal, rids);

        return rows.map(LibraryDB.Resource.toBase);
    }



    @RequireUserPrincipal('Only users open pages')
    public async open(
        principal:   Principal.User,
        rid:         Resource.Rid,
        application: Platform.Application.Id,
    ): Promise<Resource.Base> {
        const row = await this.repository.open(principal, rid, application);

        if (!row)
            throw new NotFoundException('Not found');

        return LibraryDB.Resource.toBase(row);
    }



    public async resolveReference<R extends Resource.Rid>(
        principal: Principal,
        reference: Resource.Reference<NoInfer<R>>,
        schema:    z.ZodType<R, string>,
    ): Promise<R> {

        if (!Resource.Reference.isPath(reference))
            return reference;

        const resource = await this.getByPath(principal, reference);

        return schema.parse(resource.rid);
    }



    public async getByPath(principal: Principal, path: Resource.Path): Promise<Resource.Base> {
        const resource = await this.findByPath(principal, path);

        if (!resource)
            throw new NotFoundException('Not found');

        return resource;
    }



    public async findByPath(principal: Principal, path: Resource.Path): Promise<Resource.Base | null> {
        const row = await this.repository.getByPath(principal, Resource.parsePath(path));

        if (!row)
            return null;

        return LibraryDB.Resource.toBase(row);
    }



    // Its parent and its name, folders missing on the way created. The project must exist: 404 otherwise.
    public async ensureDestination(
        principal: Principal,
        path:      Resource.Path,
    ): Promise<Pick<Resource.Creation, 'parentRid' | 'name'>> {

        const names      = Resource.parsePath(path);
        const name       = Resource.Name.parse(names.pop());
        const parentPath = Resource.getPath(names.map(name => ({ name })));

        const parent = await this.folders.ensure(principal, parentPath);

        return {
            parentRid: parent.rid,
            name,
        };
    }



    // Root first; ancestors the principal can't discover are left out (RLS).
    public async path(principal: Principal, rid: Resource.Rid): Promise<Resource.Base[]> {
        const rows = await this.repository.path(principal, rid);

        if (rows.at(-1)?.rid !== rid)                                   // the resource itself is hidden
            throw new NotFoundException('Not found');

        return rows.map(LibraryDB.Resource.toBase);
    }



    // The root of its path: itself, for a project.
    public async getProjectOf(principal: Principal, rid: Resource.Rid): Promise<Resource.Base> {
        const [project] = await this.path(principal, rid);

        return project;
    }



    @Transactional()
    public async getTree(
        principal: Principal,
        root:      Resource.Rid,
        depth:     number,
        type:      Resource.Type | undefined,
        offset:    number,
        limit:     number,
    ): Promise<Resource.TreeEntry[]> {

        const path = await this.path(principal, root);
        const base = Resource.getPath(path);
        const rows = await this.repository.getTree(principal, root, depth, type, offset, limit);

        return rows.map(row => ({
            ...row,
            path: base + row.path,
        }));
    }



    // Hidden ones only if asked; 404 if the parent itself can't be seen.
    public async listChildren(
        principal: Principal,
        parentRid: Resource.Rid,
        request:   Library.API.Resource.ListChildren.Request,
    ): Promise<Library.API.Resource.ListChildren.Response> {

        await this.get(principal, parentRid);

        return this.repository.listChildren(principal, parentRid, request);
    }



    // Write on it (RLS), as a rename.
    public async setFlag(principal: Principal, rid: Resource.Rid, flag: Resource.Flag, on: boolean): Promise<void> {
        await this.repository.setFlag(principal, rid, flag, on);
    }



    public async rename(principal: Principal, rid: Resource.Rid, name: string): Promise<void> {
        await this.repository.rename(principal, rid, name);
    }



    // RLS needs write on the resource and on the new parent.
    public async move(principal: Principal, rid: Resource.Rid, parentRid: Resource.Rid): Promise<void> {
        await this.repository.move(principal, rid, parentRid);
    }



    public async trash(principal: Principal, rid: Resource.Rid): Promise<void> {
        await this.trashService.trash(principal, rid);
    }
}
