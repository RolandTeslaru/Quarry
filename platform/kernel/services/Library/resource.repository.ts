import { Injectable, NotFoundException } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { Foundations, type Identity, Library, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireAffected } from '@quarry/platform-kernel/db/errors';
import { AllowTrashed, Repository, isLive, liveResources } from '@quarry/platform-kernel/db/transactional';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { LibraryDB } from './library.db';

import Pagination = Foundations.Pagination;

/** Row operations on library.resource. Trashed resources — and anything under them — read as absent. */
@Injectable()
export class ResourceRepository extends Repository<LibraryDB.Tables> {

    public constructor(private readonly audit: AuditRepository) {
        super();
    }



    // Unless it or an ancestor is trashed.
    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Library.Resource.Rid): Promise<LibraryDB.Resource.Row | null> {
        const [row] = await this.getMany(principal, [rid]);

        return row ?? null;
    }



    // Those that are live and visible: a trashed one is left out, not refused.
    @Transactional()
    @Repository.Operation()
    public async getMany(
        principal:      Principal,
        @AllowTrashed() rids: Library.Resource.Rid[],
    ): Promise<LibraryDB.Resource.Row[]> {
        return this.trx
            .selectFrom('library.resource as r')
            .selectAll('r')
            .where('r.rid', 'in', rids)
            .where(isLive('r.rid'))
            .execute();
    }



    // It, and the audit `open`, in one transaction. Null: not there, or not theirs to see.
    @Transactional()
    @Repository.Operation({ accepts: ['user'] })
    public async open(
        principal:   Principal.User,
        rid:         Library.Resource.Rid,
        application: Platform.Application.Id,
    ): Promise<LibraryDB.Resource.Row | null> {
        const row = await this.get(principal, rid);                 // joins this transaction

        if (row)
            await this.audit.recordOpen(principal, { rid, type: row.type, application });  // joins this transaction

        return row;
    }



    @Transactional()
    @Repository.Operation()
    public async projects(principal: Principal): Promise<LibraryDB.Resource.Row[]> {
        return this.trx
            .selectFrom('library.resource')
            .selectAll()
            .where('parent_rid', 'is', null)
            .where('trashed_at', 'is', null)
            .orderBy('name')
            .execute();
    }



    // Types the explorer lists (credentials are Keychain's); hidden ones only if asked.
    @Transactional()
    @Repository.Operation()
    public async listChildren(
        principal: Principal,
        parentRid: Library.Resource.Rid,
        request:   Library.API.Resource.ListChildren.Request,
    ): Promise<Library.API.Resource.ListChildren.Response> {

        const { includeHidden, offset, limit } = request;

        let query = this.trx
            .selectFrom('library.resource as r')
            .innerJoin('library.resource_type as t', 't.type', 'r.type')
            .selectAll('r')
            .where('r.parent_rid', '=', parentRid)
            .where('r.trashed_at', 'is', null)
            .where('t.show_in_explorer', '=', true);

        if (!includeHidden)
            query = query.where(sql<boolean>`NOT ('hidden' = ANY(r.flags))`);

        const rows = await query
            .orderBy('r.type')
            .orderBy('r.name')
            .orderBy('r.rid')
            .offset(offset)
            .limit(limit + 1)
            .execute();

        const { items, nextOffset } = Pagination.Offset.toPage(rows, request);

        return {
            children: items.map(LibraryDB.Resource.toBase),
            nextOffset,
        };
    }



    // Traverse visible parents only, so a hidden folder also hides its descendants.
    @Transactional()
    @Repository.Operation()
    public async getTree(
        principal: Principal,
        root:      Library.Resource.Rid,
        depth:     number,
        type:      Library.Resource.Type | undefined,
        offset:    number,
        limit:     number,
    ) {

        const filter = type ? sql`AND type = ${type}` : sql``;

        const { rows } = await sql<Library.Resource.TreeEntry>`
            WITH RECURSIVE tree AS (
                SELECT rid, type, ''::text AS path, 0 AS depth
                  FROM library.resource
                 WHERE rid = ${root}

                UNION ALL

                SELECT r.rid, r.type, tree.path || '/' || r.name, tree.depth + 1
                  FROM tree
                  JOIN library.resource r ON r.parent_rid = tree.rid
                  JOIN library.resource_type t ON t.type = r.type
                 WHERE tree.depth < ${depth}
                   AND r.trashed_at IS NULL
                   AND t.show_in_explorer
                   AND NOT ('hidden' = ANY(r.flags))
            )
            SELECT rid, type, path
              FROM tree
             WHERE depth > 0 ${filter}
             ORDER BY path, rid
             LIMIT ${limit} OFFSET ${offset}
        `.execute(this.trx);

        return rows;
    }



    // Names root first, each step the user's to see (RLS). Null: no such path, or part of it hidden.
    @Transactional()
    @Repository.Operation()
    public async getByPath(principal: Principal, names: string[]): Promise<LibraryDB.Resource.Row | null> {
        let current: LibraryDB.Resource.Row | null = null;

        for (const name of names) {
            let query = this.trx
                .selectFrom('library.resource')
                .selectAll()
                .where('name', '=', name)
                .where('trashed_at', 'is', null);

            query = current
                ? query.where('parent_rid', '=', current.rid)
                : query.where('parent_rid', 'is', null);

            current = (await query.executeTakeFirst()) ?? null;

            if (!current)
                return null;
        }

        return current;
    }



    // Missing folders below the project created as `mkdir -p` would, the last with `flags`. Null: no visible project.
    @Transactional()
    @Repository.Operation()
    public async ensureFolders(
        principal: Principal,
        names:     string[],
        flags:     Partial<Library.Resource.Flags> = {},
    ): Promise<LibraryDB.Resource.Row | null> {

        const [projectName, ...folderNames] = names;

        let current = await this.getByPath(principal, [projectName]);

        if (!current)
            return null;

        for (const [index, name] of folderNames.entries()) {
            const existing = await this.trx
                .selectFrom('library.resource')
                .selectAll()
                .where('parent_rid', '=', current.rid)
                .where('name', '=', name)
                .where('trashed_at', 'is', null)
                .executeTakeFirst();

            const isLast = index === folderNames.length - 1;

            current = existing ?? await this.insert(principal, {
                rid:         Library.Folder.createRid(),
                type:        'folder',
                name,
                description: null,
                parentRid:   current.rid,
                flags:       isLast ? flags : {},
            });
        }

        return current;
    }



    // Root first, the resource itself last.
    @Transactional()
    @Repository.Operation()
    public async path(principal: Principal, rid: Library.Resource.Rid): Promise<LibraryDB.Resource.Row[]> {
        return this.trx
            .selectFrom('library.resource_ancestor as a')
            .innerJoin('library.resource as r', 'r.rid', 'a.ancestor_rid')
            .selectAll('r')
            .where('a.resource_rid', '=', rid)
            .orderBy('a.depth', 'desc')
            .execute();
    }



    // The only way a library row is created: by ProjectService and FolderService, every other type through
    // @EnsureResource in its create's transaction. A hidden parent 404s like a missing one, or the 403 would reveal it.
    @Transactional()
    @Repository.Operation()
    public async insert(principal: Principal, values: {
        rid:         Library.Resource.Rid;
        type:        Library.Resource.Type;
        name:        string;
        description: string | null;
        parentRid:   Library.Resource.Rid | null;
        flags?:      Partial<Library.Resource.Flags>;
    }): Promise<LibraryDB.Resource.Row> {
        if (values.parentRid && !(await this.isLiveAndVisible(values.parentRid)))
            throw new NotFoundException('Not found');

        await this.trx
            .insertInto('library.resource')
            .values({
                rid:         values.rid,
                type:        values.type,
                name:        values.name,
                description: values.description,
                parent_rid:  values.parentRid,
                flags:       Library.Resource.getFlagsOn(values.flags ?? {}),
                created_by:  Principal.actorOf(principal),
            })
            .execute();

        // Not `returning`: a project is its creator's to see only once the insert's trigger has granted it to them.
        return this.trx
            .selectFrom('library.resource')
            .selectAll()
            .where('rid', '=', values.rid)
            .executeTakeFirstOrThrow();
    }



    // RLS needs write on it, as for a rename.
    @Transactional()
    @Repository.Operation()
    public async setFlag(
        principal: Principal,
        rid:       Library.Resource.Rid,
        flag:      Library.Resource.Flag,
        on:        boolean,
    ): Promise<void> {
        const flags = on
            ? sql<Library.Resource.Flag[]>`CASE WHEN ${flag} = ANY(flags) THEN flags ELSE array_append(flags, ${flag}) END`
            : sql<Library.Resource.Flag[]>`array_remove(flags, ${flag})`;

        requireAffected(await this.trx
            .updateTable('library.resource')
            .set({
                flags,
                updated_at: new Date(),
            })
            .where('rid', '=', rid)
            .executeTakeFirstOrThrow());
    }



    @Transactional()
    @Repository.Operation()
    public async rename(principal: Principal, rid: Library.Resource.Rid, name: string): Promise<void> {
        requireAffected(await this.trx
            .updateTable('library.resource')
            .set({
                name,
                updated_at: new Date(),
            })
            .where('rid', '=', rid)
            .executeTakeFirstOrThrow());
    }



    // Triggers re-link the closure table and refuse non-container parents and cycles; RLS needs write on both.
    @Transactional()
    @Repository.Operation()
    public async move(principal: Principal, rid: Library.Resource.Rid, parentRid: Library.Resource.Rid): Promise<void> {
        requireAffected(await this.trx
            .updateTable('library.resource')
            .set({
                parent_rid: parentRid,
                updated_at: new Date(),
            })
            .where('rid', '=', rid)
            .executeTakeFirstOrThrow());
    }



    @Transactional()
    @Repository.Operation()
    public async trash(principal: Principal, rid: Library.Resource.Rid): Promise<void> {
        requireAffected(await this.trx
            .updateTable('library.resource')
            .set({
                trashed_at: new Date(),
                trashed_by: Principal.actorOf(principal),
            })
            .where('rid', '=', rid)
            .where('trashed_at', 'is', null)
            .executeTakeFirstOrThrow());
    }



    // Resources trashed themselves that the explorer lists, newest first; what's under them goes with them.
    @Transactional()
    @Repository.Operation()
    public async listTrash(
        principal: Principal,
        request:   Library.API.Resource.ListTrash.Request,
    ): Promise<Library.API.Resource.ListTrash.Response> {

        const { offset, limit } = request;

        const rows = await this.trx
            .selectFrom('library.resource as r')
            .innerJoin('library.resource_type as t', 't.type', 'r.type')
            .selectAll('r')
            .where('r.trashed_at', 'is not', null)
            .where('r.purge_started_at', 'is', null)
            .where('t.show_in_explorer', '=', true)
            .orderBy('r.trashed_at', 'desc')
            .orderBy('r.rid')
            .offset(offset)
            .limit(limit + 1)
            .execute();

        const { items, nextOffset } = Pagination.Offset.toPage(rows, request);

        return {
            resources: items.map(LibraryDB.Resource.toBase),
            nextOffset,
        };
    }



    // What the trash sweep purges, oldest first: trashed itself before `dueBefore` and not purged yet, or a purge that
    // started before `stuckBefore` and never finished. Only under something trashed isn't due on its own: it goes with it.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async listDue(
        principal:   Principal.Service,
        dueBefore:   Date,
        stuckBefore: Date,
    ): Promise<Library.Resource.Rid[]> {
        const rows = await this.trx
            .selectFrom('library.resource')
            .select('rid')
            .where((eb) => eb.or([
                eb.and([
                    eb('trashed_at', '<', dueBefore),
                    eb('purge_started_at', 'is', null),
                ]),
                eb.and([
                    eb('purge_started_at', '<', stuckBefore),
                    eb('purged_at', 'is', null),
                ]),
            ]))
            .orderBy('trashed_at')
            .execute();

        return rows.map(row => row.rid);
    }



    // The tombstones, deepest first: a folder after what was in it.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async listPurged(principal: Principal.Service): Promise<Library.Resource.Rid[]> {
        const rows = await this.trx
            .selectFrom('library.resource as r')
            .innerJoin('library.resource_ancestor as a', 'a.resource_rid', 'r.rid')
            .select('r.rid')
            .select((eb) => eb.fn.max('a.depth').as('depth'))
            .where('r.purged_at', 'is not', null)
            .groupBy('r.rid')
            .orderBy('depth', 'desc')
            .execute();

        return rows.map(row => row.rid);
    }



    // A tombstone, for good: its grants, ancestry and lineage edges go with it (cascade). Whatever still refers to it
    // (a recipe naming it, a child's parent) refuses, as its RESTRICT says: a 404, from the driver's error.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async deletePurged(principal: Principal.Service, @AllowTrashed() rid: Library.Resource.Rid): Promise<void> {
        requireAffected(await this.trx
            .deleteFrom('library.resource')
            .where('rid', '=', rid)
            .where('purged_at', 'is not', null)
            .executeTakeFirst());
    }



    // All or none: one the principal can't find or write (RLS) 404s, a name a live sibling took since 409s.
    @Transactional()
    @Repository.Operation()
    public async restore(principal: Principal, rids: Library.Resource.Rid[]): Promise<void> {
        const result = await this.trx
            .updateTable('library.resource')
            .set({
                trashed_at: null,
                trashed_by: null,
            })
            .where('rid', 'in', rids)
            .where('trashed_at', 'is not', null)
            .where('purge_started_at', 'is', null)
            .executeTakeFirstOrThrow();

        if (Number(result.numUpdatedRows) !== rids.length)
            throw new NotFoundException('Not found');
    }



    // Trashed itself, not only under something trashed; purged already or not. Null otherwise (or hidden, RLS).
    @Transactional()
    @Repository.Operation()
    public async getTrashed(
        principal:      Principal,
        @AllowTrashed() rid: Library.Resource.Rid,
    ): Promise<LibraryDB.Resource.Row | null> {
        const row = await this.trx
            .selectFrom('library.resource')
            .selectAll()
            .where('rid', '=', rid)
            .where('trashed_at', 'is not', null)
            .executeTakeFirst();

        return row ?? null;
    }



    // It and everything under it, deepest first: a purge's order, each folder after what's in it.
    @Transactional()
    @Repository.Operation()
    public async getSubtree(
        principal:      Principal,
        @AllowTrashed() rid: Library.Resource.Rid,
    ): Promise<Pick<LibraryDB.Resource.Row, 'rid' | 'type'>[]> {
        return this.trx
            .selectFrom('library.resource_ancestor as a')
            .innerJoin('library.resource as r', 'r.rid', 'a.resource_rid')
            .select(['r.rid', 'r.type'])
            .where('a.ancestor_rid', '=', rid)
            .orderBy('a.depth', 'desc')
            .execute();
    }



    // They and everything under them, live or trashed, by name: once each, though one is under another.
    @Transactional()
    @Repository.Operation()
    public async getSubtreeMany(principal: Principal, rids: Library.Resource.Rid[]): Promise<LibraryDB.Resource.Row[]> {
        return this.trx
            .selectFrom('library.resource as r')
            .selectAll('r')
            .where('r.rid', 'in', (eb) => eb
                .selectFrom('library.resource_ancestor')
                .select('resource_rid')
                .where('ancestor_rid', 'in', rids))
            .orderBy('r.name')
            .execute();
    }



    // Marked before their content goes: from now on never restored. What's only under the trashed one takes its trash
    // stamp, so every tombstone is trashed itself. The first start, and an earlier trashing, kept on a retry.
    @Transactional()
    @Repository.Operation()
    public async markPurgeStartedMany(
        principal: Principal,
        rids:      Library.Resource.Rid[],
        trashed:   { at: Date; by: Identity.User.Rid | null },
    ): Promise<void> {
        const result = await this.trx
            .updateTable('library.resource')
            .set({
                trashed_at:       sql`coalesce(trashed_at, ${trashed.at})`,
                trashed_by:       sql`case when trashed_at is null then ${trashed.by} else trashed_by end`,
                purge_started_at: sql`coalesce(purge_started_at, now())`,
            })
            .where('rid', 'in', rids)
            .executeTakeFirstOrThrow();

        if (Number(result.numUpdatedRows) !== rids.length)
            throw new NotFoundException('Not found');
    }



    // The first purge's time kept on a retry.
    @Transactional()
    @Repository.Operation()
    public async markPurgedMany(principal: Principal, rids: Library.Resource.Rid[]): Promise<void> {
        const result = await this.trx
            .updateTable('library.resource')
            .set({ purged_at: sql`coalesce(purged_at, now())` })
            .where('rid', 'in', rids)
            .where('purge_started_at', 'is not', null)
            .executeTakeFirstOrThrow();

        if (Number(result.numUpdatedRows) !== rids.length)
            throw new NotFoundException('Not found');
    }



    /** Live (the whole tree) and visible to the transaction's user (RLS; everything for the system). */
    private async isLiveAndVisible(rid: Library.Resource.Rid): Promise<boolean> {
        if (!(await liveResources(this.trx, [rid])).has(rid))
            return false;

        const visible = await this.trx
            .selectFrom('library.resource')
            .select('rid')
            .where('rid', '=', rid)
            .executeTakeFirst();

        return visible !== undefined;
    }
}
