import { NotFoundException } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { TransactionalAdapterKysely } from '@nestjs-cls/transactional-adapter-kysely';
import { sql, type QueryExecutorProvider } from 'kysely';
import { Library } from '@quarry/shared/domain';
import { db } from '../pool';

// Whether library resources are live — they exist, aren't trashed, and no
// ancestor is. Asks `library.is_live` and `library.trashed_resources`, which see the
// whole tree whatever the user may see (RLS). Infrastructure, not a repository: @Repository.Operation checks
// liveness before every method, so it can't go through one.

/** Which of these RIDs are live. One query for any number, in the caller's transaction. */
export async function liveResources(trx: QueryExecutorProvider, rids: Library.Resource.Rid[]): Promise<Set<Library.Resource.Rid>> {
    if (rids.length === 0)
        return new Set();

    const { rows } = await sql<{ rid: Library.Resource.Rid }>`
        select rid from unnest(${rids}::text[]) as t(rid) where library.is_live(rid)`.execute(trx);

    return new Set(rows.map((row) => row.rid));
}

/**
 * For queries that list resources and must drop dead ones: the trash is read once per query, not checked for every row.
 * The column has to be a resource that exists. A table whose `rid` references library.resource needs no join for it.
 */
export const isLive = (column: string) =>
    sql<boolean>`${sql.ref(column)} not in (select library.trashed_resources())`;

/** 404 unless every RID is live: exists, isn't trashed, and no ancestor is. Gatekeeper's asserts ask it. */
export async function assertLive(rids: Iterable<Library.Resource.Rid>): Promise<void> {

    const list = Array.from(rids);

    if (list.length === 0)
        return;

    const host = TransactionHost.getInstance<TransactionalAdapterKysely<unknown>>();
    const trx  = host.isTransactionActive() ? host.tx : db();
    const live = await liveResources(trx, list);

    for (const rid of list)
        if (!live.has(rid))
            throw new NotFoundException('Not found');
}



const ALLOW_TRASHED = Symbol.for('quarry.repository.allowTrashed');

/**
 * Exempts one parameter from @Repository.Operation's liveness check — for the few
 * paths that act on trashed resources on purpose (restore, purge, trash
 * listing). Decided per parameter: restore(principal, @AllowTrashed() rid, parentRid)
 * still requires the destination to be live.
 */
export function AllowTrashed(): ParameterDecorator {
    return (target, key, index) => {
        const holder = target as Record<symbol, Map<string | symbol | undefined, Set<number>> | undefined>;
        const byMethod = (holder[ALLOW_TRASHED] ??= new Map());
        const indexes = byMethod.get(key) ?? new Set<number>();

        indexes.add(index);
        byMethod.set(key, indexes);
    };
}



export function allowedTrashed(target: object, key: string | symbol): Set<number> {
    return (target as Record<symbol, Map<string | symbol, Set<number>> | undefined>)[ALLOW_TRASHED]?.get(key) ?? new Set();
}



export function getLivenessCheck(args: unknown[], exempt: Set<number>) {

    const rids = resourceRidsOf(args, exempt);

    return async (trx: QueryExecutorProvider): Promise<void> => {
        if (rids.length === 0)
            return;

        const live = await liveResources(trx, rids);

        if (rids.some((rid) => !live.has(rid)))
            throw new NotFoundException('Not found');
    };
}



function resourceRidsOf(args: unknown[], exempt: Set<number>): Library.Resource.Rid[] {
    const rids: Library.Resource.Rid[] = [];

    args.forEach((arg, index) => {
        if (index === 0 || exempt.has(index) || typeof arg !== 'string')
            return;

        const parsed = Library.Resource.Rid.safeParse(arg);

        if (parsed.success)
            rids.push(parsed.data);
    });

    return rids;
}
