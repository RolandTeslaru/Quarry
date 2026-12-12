import { ForbiddenException } from '@nestjs/common';
import type { Principal } from './principal';

type UserMethod<Args extends unknown[], Result> = (principal: Principal.User, ...args: Args) => Promise<Result>;



export function RequireUserPrincipal(reason = 'Only users can do this') {
    return requirePrincipal(principal => principal.type === 'user', reason);
}



export function RequirePersonalSession() {
    return requirePrincipal(
        principal => principal.type === 'user' && principal.via === undefined && principal.scope === undefined,
        'Sign in with your own session to manage personal access tokens',
    );
}



function requirePrincipal(accepts: (principal: Principal) => boolean, reason: string) {

    return function <Args extends unknown[], Result>(
        _target:    object,
        _key:       string | symbol,
        descriptor: TypedPropertyDescriptor<UserMethod<Args, Result>>,
    ): void {

        const original = descriptor.value as UserMethod<Args, Result>;

        descriptor.value = async function (this: unknown, principal: Principal.User, ...rest: Args) {

            if (!accepts(principal))
                throw new ForbiddenException(reason);

            return original.call(this, principal, ...rest);
        };
    };
}
