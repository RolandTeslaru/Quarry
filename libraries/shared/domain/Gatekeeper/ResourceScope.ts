import { z } from "zod"
import { Resource } from "../Library/Resource"
import { Action } from "./Action"
import { Role } from "./Role"

// Forge jobs carry exact resource actions in their signed claims.
export namespace ResourceScope {

    export const Schema = z.record(Resource.Rid, Action.Name)



    export function getRankCap(scope: ResourceScope, rid: Resource.Rid): Role.Rank {
        const action = scope[rid]

        return action ? Action.MINIMUM_RANK[action] : 0
    }



    export function allow(scope: ResourceScope, rid: Resource.Rid, action: Action.Name): void {
        if (getRankCap(scope, rid) < Action.MINIMUM_RANK[action])
            scope[rid] = action
    }
}
export type ResourceScope = z.infer<typeof ResourceScope.Schema>
