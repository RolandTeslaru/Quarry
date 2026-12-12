import { AsyncLocalStorage } from 'node:async_hooks';
import { InternalServerErrorException, NotFoundException } from '@nestjs/common';
import type { Transaction } from 'kysely';
import { Library } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import type { LibraryDB } from '@quarry/platform-kernel/services/Library/library.db';
import { liveResources } from './liveness';
import { PLATFORM_ROLES, type Database } from './pool';
import { catchDatabaseErrors } from './errors';

type Kind                        = Principal['type'];
type PrincipalOf<K extends Kind> = Extract<Principal, { type: K }>;
type CommitCallback              = () => Promise<unknown>;

interface TransactionContext {

    readonly trx:         Transaction<unknown>;
    readonly principal:   Principal;
    readonly database:    Database<unknown>;
    readonly afterCommit: Map<string, CommitCallback>;
}

const DATABASE = Symbol.for('quarry.repository.database');
const log      = System.log.withContext('Database');

const transactionStorage = new AsyncLocalStorage<TransactionContext>();
const resourceStorage    = new AsyncLocalStorage<LibraryDB.Resource.Row>();



export function runWithResource<R>(row: LibraryDB.Resource.Row, fn: () => R): R {
    return resourceStorage.run(row, fn);
}



function getDatabase(instance: object): Database<unknown> {

    const database = (instance.constructor as unknown as Record<symbol, Database<unknown> | undefined>)[DATABASE];

    if (!database)
        throw new InternalServerErrorException('@Transactional on a class that does not extend Repository(...)');

    return database;
}



function getTransactionContext(): TransactionContext {

    const context = transactionStorage.getStore();

    if (!context)
        throw new InternalServerErrorException('No open transaction — is the method missing @Transactional?');

    return context;
}



export function currentTransaction(): Transaction<unknown> {
    return getTransactionContext().trx;
}



// Joined calls share one callback per key, even when several repositories publish to the same queue.
export function afterCommit(key: string, callback: CommitCallback): void {
    getTransactionContext().afterCommit.set(key, callback);
}



export function Repository<T>(database: Database<T>) {

    abstract class RepositoryBase {

        public static readonly [DATABASE] = database;



        protected get trx(): Transaction<T> {
            return currentTransaction() as Transaction<T>;
        }



        protected get resource(): LibraryDB.Resource.Row {

            const row = resourceStorage.getStore();

            if (!row)
                throw new InternalServerErrorException('No resource — is the method missing @EnsureResource?');

            return row;
        }
    }

    return RepositoryBase;
}



const ALL_KINDS: readonly Kind[] = ['user', 'delegate', 'service'];



function samePrincipal(open: Principal, next: Principal): boolean {
    switch (open.type) {
        case 'user':     return next.type === 'user' && next.userRid === open.userRid;
        case 'delegate': return next.type === 'delegate' && next.userRid === open.userRid && next.via === open.via;
        case 'service':  return next.type === 'service';
    }
}

const ALLOW_TRASHED = Symbol.for('quarry.repository.allowTrashed');

/**
 * Exempts one parameter from @Transactional's liveness check — for the few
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



function allowedTrashed(target: object, key: string | symbol): Set<number> {
    return (target as Record<symbol, Map<string | symbol, Set<number>> | undefined>)[ALLOW_TRASHED]?.get(key) ?? new Set();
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

type MethodDecoratorFor<P extends Principal> =
    <M extends (principal: P, ...rest: never[]) => Promise<unknown>>(
        target: object, key: string | symbol, descriptor: TypedPropertyDescriptor<M>,
    ) => void;

/**
 * Opens a transaction as the principal in the method's first argument.
 *
 *   @Transactional()            any principal — the usual case; services pass theirs on
 *   @Transactional('service')   system-only (housekeeping, permission lookups)
 *
 * Inside the transaction, before the method runs, every top-level argument
 * that is a library-resource RID (project, folder, dataset, source — detected
 * by value) must be live: it exists, isn't trashed, and no ancestor is.
 * Otherwise 404. Exempt a parameter with @AllowTrashed(). RIDs inside payload
 * objects aren't checked — the convention is: resources you act on are
 * top-level parameters; @EnsureResource checks a new resource's parent.
 *
 * Kinds are checked at compile time and at runtime. Driver errors become HTTP
 * exceptions.
 */
export function Transactional(): MethodDecoratorFor<Principal>;
export function Transactional<K extends [Kind, ...Kind[]]>(...accepted: K): MethodDecoratorFor<PrincipalOf<K[number]>>;
export function Transactional(...requested: Kind[]): MethodDecoratorFor<Principal> {
    const accepted = requested.length > 0 ? requested : ALL_KINDS;

    return function <M extends (principal: Principal, ...rest: never[]) => Promise<unknown>>(
        target: object,
        key: string | symbol,
        descriptor: TypedPropertyDescriptor<M>,
    ): void {
        const original = descriptor.value;

        if (!original)
            throw new Error(`@Transactional(${accepted.join(', ')}) must decorate a method`);

        const operation = `${(target.constructor as { name: string }).name}.${String(key)}`;
        const exempt = allowedTrashed(target, key);

        const wrapped = async function (this: object, ...args: unknown[]): Promise<unknown> {
            const [principal, ...rest] = args as [Principal, ...unknown[]];

            if (!principal || !accepted.includes(principal.type))
                throw new InternalServerErrorException(`${operation} may not run as '${principal?.type}' (accepts: ${accepted.join(', ')})`);

            const rids = resourceRidsOf(args, exempt);

            const checkLive = async (trx: Transaction<unknown>): Promise<void> => {
                if (rids.length === 0)
                    return;

                const live = await liveResources(trx, rids);

                if (rids.some((rid) => !live.has(rid)))
                    throw new NotFoundException('Not found');
            };

            const call = () => original.apply(this, [principal, ...rest] as Parameters<M>);

            const database = getDatabase(this);

            // Called inside another decorated method: join its transaction — as the same principal only. Only the
            // same application's repositories and the platform's (Library, the outbox) join: another application's,
            // reached through its facade, runs in a transaction of its own, on its own roles.
            const open = transactionStorage.getStore();

            if (open && (database.roles === open.database.roles || database.roles === PLATFORM_ROLES)) {
                if (!samePrincipal(open.principal, principal))
                    throw new InternalServerErrorException(`${operation} can't join a transaction opened as another principal`);

                await checkLive(open.trx);

                return call();
            }

            const callbacks = new Map<string, CommitCallback>();

            const run = async (trx: Transaction<unknown>): Promise<unknown> => {
                await checkLive(trx);

                return transactionStorage.run({
                    trx,
                    principal,
                    database,
                    afterCommit: callbacks,
                }, call);
            };

            const result = principal.type === 'service'
                ? await database.asService(`${operation} (${principal.reason})`, run)
                : await database.asUser(principal, run);

            // An independent commit can still have a caller's transaction on the stack.
            for (const [key, callback] of callbacks) {
                try {
                    await transactionStorage.exit(callback);
                }
                catch (error) {
                    log.error('After-commit callback failed', {
                        key,
                        error: error instanceof Error ? error.message : String(error),
                    });
                }
            }

            return result;
        };

        descriptor.value = catchDatabaseErrors(wrapped, operation) as unknown as M;
    };
}
