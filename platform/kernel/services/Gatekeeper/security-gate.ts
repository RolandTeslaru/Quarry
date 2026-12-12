import type { Gatekeeper, Library } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import type { AssertOptions, GatekeeperService } from './gatekeeper.service';

type RidSecond<M> = M extends (principal: never, rid: infer R, ...rest: never[]) => unknown
    ? ([R] extends [Library.Resource.Rid] ? unknown : { error: 'second parameter must be a library resource Rid' })
    : never;


// The methods SecurityGate has wrapped, so a decorator above one can tell it would run before the gate (@Cached).
const gatedMethods = new WeakSet<object>();

export const isGated = (method: object): boolean => gatedMethods.has(method);


// Gates a service method shaped (principal, resourceRid, ...rest): asserts `action` on the resource before the method
// runs, and that it's live unless `allowTrashed`. Service principals pass the rank check.
//
// Only for rules row-level security can't express: RLS already decides every plain read and write of a row. Use it
// when the method's effect isn't a row (a queued job, a probe, object storage, Git), when its action is stricter than
// the row's policy (revealing a credential), when RLS would answer with a silent empty result, or when side effects
// come before the guarded row. Compound checks call `this.gatekeeper.assert` themselves. Never on the same method as
// @Repository.Operation.
export function SecurityGate(action: Gatekeeper.Action.Name, options: AssertOptions = {}) {

    // Any principal type: a method may take a narrower one (Principal.User) that an outer decorator guarantees.
    return function <M extends (principal: never, rid: never, ...rest: never[]) => Promise<unknown>>(
        _target:    object,                                 // the class injects GatekeeperService as `gatekeeper`, private is fine
        _key:       string | symbol,
        descriptor: TypedPropertyDescriptor<M> & RidSecond<M>,
    ): void {

        const original = descriptor.value as unknown as (this: unknown, ...args: unknown[]) => Promise<unknown>;

        descriptor.value = async function (this: { gatekeeper: GatekeeperService }, principal: Principal, rid: Library.Resource.Rid, ...rest: unknown[]) {

            await this.gatekeeper.assert(principal, action, rid, options);

            return original.call(this, principal, rid, ...rest);
        } as unknown as M;

        gatedMethods.add(descriptor.value as object);
    };
}
