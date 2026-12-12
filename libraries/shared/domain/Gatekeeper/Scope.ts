import { z } from "zod"
import { Resource } from "../Library/Resource"
import { Service as PlatformService } from "../Platform/Service"
import { Action } from "./Action"
import { Role } from "./Role"

/**
 * What a token may do at most, by resource: a cap on its user's own roles, never a grant. A resource outside it
 * can't be touched at all; a token without one is its user's, uncapped. A job's token is scoped to its own
 * resources (Forge.Recipe.getJobScope).
 */
export namespace Scope {

    export const Schema = z.record(Resource.Rid, Action.Name)

    /** The highest rank the scope allows on the resource: none outside it. */
    export const getRankCap = (scope: Scope, rid: Resource.Rid): Role.Rank => scope[rid] ? Action.MINIMUM_RANK[scope[rid]] : 0

    /** Lets the scope do at least `action` on the resource: an entry is only ever raised, never lowered. */
    export function allow(scope: Scope, rid: Resource.Rid, action: Action.Name): void {
        if (getRankCap(scope, rid) < Action.MINIMUM_RANK[action])
            scope[rid] = action
    }
}
export type Scope = z.infer<typeof Scope.Schema>
