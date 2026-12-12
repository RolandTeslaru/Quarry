import { InternalServerErrorException } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { TransactionalAdapterKysely } from '@nestjs-cls/transactional-adapter-kysely';
import type { Kysely } from 'kysely';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { getCurrentResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import type { LibraryDB } from '@quarry/platform-kernel/services/Library/library.db';
import { catchDatabaseErrors } from '../errors';
import { allowedTrashed, getLivenessCheck } from './liveness';
import { PrincipalScope } from './principal-scope';

type Kind                        = Principal['type'];
type PrincipalOf<K extends Kind> = Extract<Principal, { type: K }>;

type RepositoryMethod<P extends Principal, Args extends unknown[], Result> =
    (principal: P, ...args: Args) => Promise<Result>;

type RepositoryDecorator<P extends Principal> = <Args extends unknown[], Result>(
    target:     object,
    key:        string | symbol,
    descriptor: { value?: RepositoryMethod<P, Args, Result> },
) => void;

interface OperationOptions<K extends Kind = Kind> {
    readonly accepts: readonly [K, ...K[]];
}

const ALL_KINDS: readonly Kind[] = ['user', 'delegate', 'service'];



export abstract class Repository<Tables> {

    protected readonly connectionName?: string;



    protected get trx(): Kysely<Tables> {
        return TransactionHost.getInstance<TransactionalAdapterKysely<Tables>>(this.connectionName).tx;
    }



    protected get resource(): LibraryDB.Resource.Row {
        return getCurrentResource();
    }



    /**
     * Place under `@Transactional()` so CLS has already selected the transaction.
     * `accepts` restricts which principals may call the method. The caller's role and identity
     * apply to the liveness check and the query, then the previous identity is restored.
     * Database errors become HTTP exceptions here.
     */
    public static Operation(): RepositoryDecorator<Principal>;
    public static Operation<K extends Kind>(options: OperationOptions<K>): RepositoryDecorator<PrincipalOf<K>>;
    public static Operation(options?: OperationOptions): RepositoryDecorator<Principal> {

        const accepted = options?.accepts ?? ALL_KINDS;

        return (target, key, descriptor) => {

            const method = descriptor.value;

            if (!method)
                throw new Error('@Repository.Operation must decorate a method');

            const operation    = `${target.constructor.name}.${String(key)}`;
            const allowTrashed = allowedTrashed(target, key);

            const invoke: typeof method = async function (this: object, ...args) {

                const [principal] = args;

                assertPrincipal(principal, accepted, operation);

                if (!(this instanceof Repository))
                    throw new InternalServerErrorException('@Repository.Operation requires a repository');

                const trx       = this.trx;
                const scope     = PrincipalScope.current(this.connectionName);
                const checkLive = getLivenessCheck(args, allowTrashed);

                return scope.run(trx, principal, async () => {
                    await checkLive(trx);

                    return method.apply(this, args);
                });
            };

            descriptor.value = catchDatabaseErrors(invoke, operation);
        };
    }
}



function assertPrincipal(principal: Principal, accepted: readonly Kind[], operation: string): void {

    if (!principal || !accepted.includes(principal.type))
        throw new InternalServerErrorException(
            `${operation} may not run as '${principal?.type}' (accepts: ${accepted.join(', ')})`,
        );
}
