import type { Catalog, Gatekeeper, Identity } from '@quarry/shared/domain';


// Who is acting. Every repository method and every gated service method takes one first, and passes it on.
//
//   User      a member, proven by a token on the request: their own session, or one minted for work outside the
//             server (a job's runtime, a check's container, an IDE).
//   Delegate  a member, named by the server's own background work for them. No token, so no scope.
//   Service   the system on its own. Bypasses Gatekeeper.
//
// A user and a delegate are checked alike: as that member, with their grants. If they lose access, so does the work.
export namespace Principal {

    // ─── User ───────────────────────────────────────────────────────────────
    export interface User {

        readonly type:          'user';
        readonly userRid:       Identity.User.Rid;
        readonly workspaceRole: Identity.User.WorkspaceRole;

        // A minted token's only: absent for someone's own session.
        readonly via?:          string;                              // its work: 'forge-job', 'check'
        readonly scope?:        Gatekeeper.Scope;                    // its cap, by resource: never an admin
        readonly provenance?:   Catalog.Transaction.Provenance;      // what its work records on what it writes
    }



    // ─── Delegate ───────────────────────────────────────────────────────────
    export interface Delegate {

        readonly type:    'delegate';
        readonly userRid: Identity.User.Rid;
        readonly via:     string;      // what's acting, e.g. `check-run:<rid>`: audit only, never access
    }

    export function delegate(userRid: Identity.User.Rid, via: string): Delegate {
        return { type: 'delegate', userRid, via };
    }



    // ─── Service ────────────────────────────────────────────────────────────
    export interface Service {

        readonly type:   'service';
        readonly reason: string;
    }

    export function SELF(reason: string): Service {
        return { type: 'service', reason };
    }



    // ─── Helpers ────────────────────────────────────────────────────────────
    // A delegate when there's a member to act for, else the system.
    export function onBehalfOf(userRid: Identity.User.Rid | null, via: string): Delegate | Service {

        if (userRid)
            return delegate(userRid, via);

        return SELF(via);
    }

    // Who goes in `*_by` columns: the member, or null when the system acted.
    export function actorOf(principal: Principal): Identity.User.Rid | null {

        if (principal.type === 'service')
            return null;

        return principal.userRid;
    }
}
export type Principal = Principal.User | Principal.Delegate | Principal.Service;



declare module 'express' {
    interface Request {
        principal?: Principal.User;
    }
}
