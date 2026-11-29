import { Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { Library, type Platform } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireAffected } from '@quarry/platform-kernel/db/errors';
import { Repository, Transactional } from '@quarry/platform-kernel/db/repository';
import { AuditRepository } from '@quarry/platform-kernel/services/Audit/audit.repository';
import { LibraryDB } from './library.db';
import { isLive, liveResources } from '@quarry/platform-kernel/db/liveness';

/** Row operations on library.resource. Trashed resources — and anything under them — read as absent. */
@Injectable()
export class ResourceRepository extends Repository(LibraryDB.database) {

    constructor(private readonly audit: AuditRepository) {
        super();
    }

    /** The resource, unless it or an ancestor is trashed. */
    @Transactional()
    async get(principal: Principal, rid: Library.Resource.Rid): Promise<LibraryDB.Resource.Row | null> {
        const row = await this.trx
            .selectFrom('library.resource as r')
            .selectAll('r')
            .where('r.rid', '=', rid)
            .where(isLive('r.rid'))
            .executeTakeFirst();

        return row ?? null;
    }

    /** An app opening the resource's page: it, and the audit `open`, in one transaction. Null: not there, or not theirs to see. */
    @Transactional('user')
    async open(principal: Principal.User, rid: Library.Resource.Rid, application: Platform.Application.Id): Promise<LibraryDB.Resource.Row | null> {
        const row = await this.get(principal, rid);                 // joins this transaction

        if (row)
            await this.audit.recordOpen(principal, { rid, type: row.type, application });  // joins this transaction

        return row;
    }

    @Transactional()
    async projects(principal: Principal): Promise<LibraryDB.Resource.Row[]> {
        return this.trx
            .selectFrom('library.resource')
            .selectAll()
            .where('parent_rid', 'is', null)
            .where('trashed_at', 'is', null)
            .orderBy('name')
            .execute();
    }

    /**
     * Live children the explorer lists — types with show_in_explorer (credentials
     * are Keychain's), and hidden ones only if asked. @Transactional checks the parent itself is live.
     */
    @Transactional()
    async children(principal: Principal, parentRid: Library.Resource.Rid, includeHidden: boolean): Promise<LibraryDB.Resource.Row[]> {
        let query = this.trx
            .selectFrom('library.resource as r')
            .innerJoin('library.resource_type as t', 't.type', 'r.type')
            .selectAll('r')
            .where('r.parent_rid', '=', parentRid)
            .where('r.trashed_at', 'is', null)
            .where('t.show_in_explorer', '=', true);

        if (!includeHidden)
            query = query.where(sql<boolean>`NOT ('hidden' = ANY(r.flags))`);

        return query
            .orderBy('r.type')
            .orderBy('r.name')
            .execute();
    }

    /**
     * The live resource at a path of names, root first: a project, then a child
     * of it by name, and so on. Names are unique among live siblings; each step
     * is the user's to see (RLS). Null: no such path, or part of it hidden.
     */
    @Transactional()
    async getByPath(principal: Principal, names: string[]): Promise<LibraryDB.Resource.Row | null> {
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

    /**
     * The folder at `names` (a project, then folders), in one transaction: each folder missing below the project is
     * created, as `mkdir -p` would, the last with these flags if it's created. Null if the project isn't there or can't
     * be seen: projects are never created here.
     */
    @Transactional()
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

    /** Root first, the resource itself last. */
    @Transactional()
    async path(principal: Principal, rid: Library.Resource.Rid): Promise<LibraryDB.Resource.Row[]> {
        return this.trx
            .selectFrom('library.resource_ancestor as a')
            .innerJoin('library.resource as r', 'r.rid', 'a.ancestor_rid')
            .selectAll('r')
            .where('a.resource_rid', '=', rid)
            .orderBy('a.depth', 'desc')
            .execute();
    }

    /**
     * A resource's library row — the only way one is created. Projects and
     * folders come here from LibraryService; every other type from its owning
     * service's create, through @EnsureResource, joining that transaction so the
     * library row and the subtype's own commit together.
     *
     * The parent must be live and visible to the user — a hidden one 404s like a
     * missing one, or the insert's 403 would reveal it exists. Whether they may
     * write into it is RLS's call on the insert.
     */
    @Transactional()
    async insert(principal: Principal, values: {
        rid:         Library.Resource.Rid;
        type:        Library.Resource.Type;
        name:        string;
        description: string | null;
        parentRid:   Library.Resource.Rid | null;
        flags?:      Partial<Library.Resource.Flags>;
    }): Promise<LibraryDB.Resource.Row> {
        if (values.parentRid && !(await this.isLiveAndVisible(values.parentRid)))
            throw new NotFoundException('Not found');

        return this.trx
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
            .returningAll()
            .executeTakeFirstOrThrow();
    }

    // RLS needs write on it, as for a rename.
    @Transactional()
    async setFlag(principal: Principal, rid: Library.Resource.Rid, flag: Library.Resource.Flag, on: boolean): Promise<void> {
        const flags = on
            ? sql<Library.Resource.Flag[]>`CASE WHEN ${flag} = ANY(flags) THEN flags ELSE array_append(flags, ${flag}) END`
            : sql<Library.Resource.Flag[]>`array_remove(flags, ${flag})`;

        requireAffected(await this.trx
            .updateTable('library.resource')
            .set({ flags, updated_at: new Date() })
            .where('rid', '=', rid)
            .executeTakeFirstOrThrow());
    }

    @Transactional()
    async rename(principal: Principal, rid: Library.Resource.Rid, name: string): Promise<void> {
        requireAffected(await this.trx
            .updateTable('library.resource')
            .set({ name, updated_at: new Date() })
            .where('rid', '=', rid)
            .executeTakeFirstOrThrow());
    }

    /**
     * Triggers re-link the closure table and reject non-container parents and
     * cycles; RLS needs write on the resource and on the new parent.
     */
    @Transactional()
    async move(principal: Principal, rid: Library.Resource.Rid, parentRid: Library.Resource.Rid): Promise<void> {
        requireAffected(await this.trx
            .updateTable('library.resource')
            .set({ parent_rid: parentRid, updated_at: new Date() })
            .where('rid', '=', rid)
            .executeTakeFirstOrThrow());
    }

    @Transactional()
    async trash(principal: Principal, rid: Library.Resource.Rid): Promise<void> {
        requireAffected(await this.trx
            .updateTable('library.resource')
            .set({ trashed_at: new Date(), trashed_by: Principal.actorOf(principal) })
            .where('rid', '=', rid)
            .where('trashed_at', 'is', null)
            .executeTakeFirstOrThrow());
    }

    // Resources trashed themselves that the explorer lists, newest first; what's under them goes with them.
    @Transactional()
    async trashed(principal: Principal): Promise<LibraryDB.Resource.Row[]> {
        return this.trx
            .selectFrom('library.resource as r')
            .innerJoin('library.resource_type as t', 't.type', 'r.type')
            .selectAll('r')
            .where('r.trashed_at', 'is not', null)
            .where('t.show_in_explorer', '=', true)
            .orderBy('r.trashed_at', 'desc')
            .execute();
    }

    // All or none: one the principal can't find or write (RLS) 404s, a name a live sibling took since 409s.
    @Transactional()
    async restore(principal: Principal, rids: Library.Resource.Rid[]): Promise<void> {
        const result = await this.trx
            .updateTable('library.resource')
            .set({ trashed_at: null, trashed_by: null })
            .where('rid', 'in', rids)
            .where('trashed_at', 'is not', null)
            .executeTakeFirstOrThrow();

        if (Number(result.numUpdatedRows) !== rids.length)
            throw new NotFoundException('Not found');
    }

    /** Live (the whole tree) and visible to the transaction's user (RLS; everything for the system). */
    private async isLiveAndVisible(rid: Library.Resource.Rid): Promise<boolean> {
        if (!(await liveResources(this.trx, [rid])).has(rid))
            return false;

        const visible = await this.trx.selectFrom('library.resource').select('rid').where('rid', '=', rid).executeTakeFirst();

        return visible !== undefined;
    }
}
