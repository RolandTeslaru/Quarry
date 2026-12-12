import { InternalServerErrorException } from '@nestjs/common';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { catchDatabaseErrors } from '../errors';
import { allowedTrashed, getLivenessCheck } from './liveness';
import { Repository } from './repository';
import { runInTransaction } from './transaction';

type Kind                        = Principal['type'];
type PrincipalOf<K extends Kind> = Extract<Principal, { type: K }>;

const ALL_KINDS: readonly Kind[] = ['user', 'delegate', 'service'];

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
        const exempt    = allowedTrashed(target, key);

        const wrapped = async function (this: object, ...args: unknown[]): Promise<unknown> {
            const [principal, ...rest] = args as [Principal, ...unknown[]];

            if (!principal || !accepted.includes(principal.type))
                throw new InternalServerErrorException(`${operation} may not run as '${principal?.type}' (accepts: ${accepted.join(', ')})`);

            const checkLive = getLivenessCheck(args, exempt);
            const call      = () => original.apply(this, [principal, ...rest] as Parameters<M>);

            if (!(this instanceof Repository))
                throw new InternalServerErrorException('@Transactional requires a repository');

            return runInTransaction(this.database, principal, operation, checkLive, call);
        };

        descriptor.value = catchDatabaseErrors(wrapped, operation) as unknown as M;
    };
}
